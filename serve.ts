import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, watch, writeFileSync, type FSWatcher } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { page } from './assets.generated';
import { add, addFault, marks } from './feedback';
import { Fault, readFolder, type Review } from './folder';
import { version } from './package.json';

/** The person's settings, read anew each time: whichever shell started the server, it does what the file says now. */
function settings() {
  const file = join(Bun.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'video-review', 'config.json');
  let given: { port?: unknown; feedback?: unknown; proxy?: unknown };
  try { given = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}; } catch (error) { throw new Error(`${file}: ${(error as Error).message}`); }
  const { port = 8474, feedback, proxy } = given, [, outside, header, value] = String(proxy ?? '').match(/^(https?:\/\/[^\s/]+)\/?\s+([\w-]+):\s*(.+)$/) ?? [];
  if (typeof port !== 'number') throw new Error(`${file}: port is a number.`);
  if (feedback !== undefined && typeof feedback !== 'string') throw new Error(`${file}: feedback is a command, such as "cat >> ideas.jsonl".`);
  // Whoever names a proxy relies on its header, so a slip must not open the server.
  if (proxy !== undefined && !outside) throw new Error(`${file}: proxy has to look like "https://review.example.net X-User: me".`);
  return { file, port, here: `http://127.0.0.1:${port}`, feedback, outside, header, value };
}
const CACHE = join(Bun.env.XDG_CACHE_HOME ?? join(homedir(), '.cache'), 'video-review', 'open');

const idOf = (folder: string) => `${basename(folder).replace(/\W+/g, '_')}_${Bun.hash(folder).toString(36).slice(0, 6)}`;
/** Asks the server as the proxy would. */
function ask(path: string, signal: AbortSignal) {
  const { here, header, value } = settings();
  return fetch(here + path, { headers: { 'x-video-review': version, ...(header && { [header]: value! }) }, signal });
}

/** Tells the server that an agent waits. It counts for as long as the connection stands, so one that died does not. */
export async function attend(folder: string, done: AbortSignal) {
  for (; !done.aborted; await Bun.sleep(500)) try {
    for await (const _ of (await ask(`/${idOf(folder)}/events?agent`, done)).body!);
  } catch { /* No server runs: what is sent once one does is still found in the folder. */ }
}

/** Checks the folder, gives it an address, starts the one server of this machine if none runs, and returns the link. */
export async function open(folder: string) {
  const id = idOf(folder), { file, port, here, outside } = settings();
  await readFolder(folder);
  mkdirSync(CACHE, { recursive: true });
  // The server finds a folder only through this file, so no request can name another one.
  writeFileSync(join(CACHE, id), folder);
  let log: string | undefined;
  for (let tries = 0; tries < 50; tries++, await Bun.sleep(100)) {
    const answer = await ask('/version', AbortSignal.timeout(2000)).catch(() => null);
    const running = await answer?.text();
    if (running === `video-review ${version}`) {
      const page = await ask(`/${id}/`, AbortSignal.timeout(10_000));
      if (page.ok) return `${outside ?? here}/${id}/`;
      throw new Error(page.status === 404 ? `The server on port ${port} was started with another XDG_CACHE_HOME or by another user, so it does not find this folder. Stop it, or name a free one as "port" in ${file}.` : await page.text());
    }
    // A server of another version stops itself when asked by this one.
    if (answer && !running!.startsWith('video-review ')) throw new Error(`Another program answers on port ${port}. Name a free one as "port" in ${file}.`);
    if (answer || log) continue;
    log = join(CACHE, '..', 'server.log');
    const out = openSync(log, 'w');
    spawn(process.execPath, [Bun.main, 'serve'], { detached: true, cwd: '/', stdio: ['ignore', out, out] }).unref();
  }
  throw new Error(`The server did not start. ${log && readFileSync(log, 'utf8')}`);
}

type Client = ReadableStreamDefaultController<string>;
/** An opened folder, for as long as somebody looks at it or waits for it. `clients` says of each whether it is an agent that waits. */
type Open = { folder: string; now: Review; clients: Map<Client, boolean>; watcher?: FSWatcher | undefined };

export function serve() {
  const { port } = settings(), opened = new Map<string, Promise<Open>>();
  const tell = ({ clients }: Open, text: string) => { for (const client of clients.keys()) client.enqueue(text); };
  const news = ({ folder, now, clients }: Open) => `data: ${JSON.stringify(marks(folder, [...clients.values()].includes(true)))}\n\nevent: own\ndata: ${now.at}\n\n`;
  async function load(id: string): Promise<Open> {
    const folder = readFileSync(join(CACHE, id), 'utf8'), review: Open = { folder, now: await readFolder(folder), clients: new Map() };
    look(review);
    return review;
  }
  /** Watches the folder that stands there now: one deleted and made again has the same path, but the old watcher would never hear of it. */
  function look(review: Open) {
    const { folder } = review;
    review.watcher?.close(); review.watcher = undefined;
    if (!existsSync(folder)) return;
    let soon: Timer;
    review.watcher = watch(folder, { recursive: true }, () => { clearTimeout(soon); soon = setTimeout(() => { if (review.watcher) void refresh(review); }, 40); });
  }
  async function refresh(review: Open) {
    look(review);
    // The page keeps the last good review; `open` names the fault to the agent.
    review.now = await readFolder(review.folder).catch(() => review.now);
    tell(review, news(review));
  }
  const get = (id: string) => opened.getOrInsertComputed(id, () => load(id).catch(error => { opened.delete(id); throw error; }));
  const close = (id: string, review: Open) => { review.watcher?.close(); review.watcher = undefined; opened.delete(id); };
  // Keeps the connections open, and tells of a mark whose agent let it lie too long.
  setInterval(async () => { for (const [id, loading] of opened) {
    const review = await loading;
    if (!review.clients.size) close(id, review); else if (review.watcher) tell(review, news(review)); else await refresh(review);
  } }, 15_000);

  Bun.serve({
    hostname: '127.0.0.1', port, idleTimeout: 60, maxRequestBodySize: 256e6,
    async fetch(request) {
      const say = (body: BodyInit | null, type = 'text/plain', status = 200) => new Response(body, { status, headers: {
        'content-type': `${type}; charset=utf-8`, 'cache-control': type.startsWith('image/') ? 'max-age=31536000, immutable' : 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
        // No other site may read, load or frame a review.
        'cross-origin-resource-policy': 'same-origin', 'content-security-policy': "frame-ancestors 'none'" } });
      const { pathname, search } = new URL(request.url), { feedback, outside, header, value } = settings(), hosts = [`127.0.0.1:${port}`, `localhost:${port}`, ...(outside ? [new URL(outside).host] : [])];
      // A foreign name that points to this machine (DNS rebinding) has the wrong Host, a foreign page the wrong Origin.
      if (!hosts.includes(request.headers.get('host') ?? '') || (header && request.headers.get(header) !== value)) return say('Not for you.', undefined, 403);
      if (!['GET', 'HEAD'].includes(request.method) && !hosts.some(host => [`http://${host}`, `https://${host}`].includes(request.headers.get('origin') ?? ''))) return say('Not from this page.', undefined, 403);
      if (pathname === '/version') {
        if (![null, version].includes(request.headers.get('x-video-review'))) setTimeout(() => process.exit(), 50);
        return say(`video-review ${version}`);
      }
      const [, id = '', path = ''] = pathname.match(/^\/(\w+)\/(.*)$/) ?? [];
      let review: Open;
      try { review = await get(id); }
      catch (error) { return error instanceof Fault ? say(error.message, undefined, 500) : say('Nothing is open here. Ask for a new link.', undefined, 404); }
      if (request.method === 'POST') {
        if (path === 'fault') { addFault(review.folder, (await request.text()).slice(0, 300)); return say(null); }
        if (path === 'feedback' && feedback) {
          const words = `${await request.text()}\n`; if (words.length > 20_000) return say('Too long.', undefined, 413);
          const command = Bun.spawn(['sh', '-c', feedback], { stdin: Buffer.from(words), stdout: 'inherit', stderr: 'inherit', timeout: 10_000 });
          return say(null, undefined, await command.exited ? 502 : 200);
        }
        if (path !== 'marks') return say('404', undefined, 404);
        add(review.folder, await request.json());
        return say(null);
      }
      if (path === 'events') {
        let client: Client;
        return say(new ReadableStream<string>({
          start(controller) { client = controller; review.clients.set(client, search === '?agent'); tell(review, news(review)); },
          cancel() { review.clients.delete(client); if (review.clients.size) tell(review, news(review)); else close(id, review); },
        }), 'text/event-stream');
      }
      if (path === '') {
        await refresh(review);
        return say(feedback ? page.index.replace('<title>', '<meta name="feedback"><title>') : page.index, 'text/html');
      }
      if (path === 'app.js') return say(page.script, 'text/javascript');
      if (path === 'style.css') return say(page.style, 'text/css');
      if (path === 'geist.woff2') return say(Buffer.from(page.font, 'base64'), 'font/woff2');
      if (path === 'licenses.txt') return say(page.licenses);
      if (path === 'data.js') return say(review.now.script, 'text/javascript');
      const picture = review.now.pictures.get(path);
      return picture ? say(picture.bytes, picture.type) : say('404', undefined, 404);
    },
  });
}
