import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const home = await realpath(await mkdtemp(join(tmpdir(), 'video-review-ask-'))), folder = join(home, 'todo');
const free = Bun.serve({ port: 0, fetch: () => new Response() }), port = free.port!;
await free.stop();
const env = { ...process.env, XDG_CACHE_HOME: join(home, 'cache'), XDG_CONFIG_HOME: join(home, 'config') };
const settings = (more: object) => writeFile(join(home, 'config', 'video-review', 'config.json'), JSON.stringify({ port, ...more }));
const started: Bun.Subprocess[] = [];
const start = (...args: string[]) => { const command = Bun.spawn(['bun', 'bin/video-review', ...args], { env, stdout: 'pipe', stderr: 'pipe' }); started.push(command); return command; };
const text = (stream: ReadableStream) => new Response(stream).text();
async function run(...args: string[]) {
  const command = start(...args), [out, error] = await Promise.all([text(command.stdout), text(command.stderr)]);
  if (await command.exited) throw new Error(error);
  return out.trim();
}
const until = async (what: () => unknown) => { for (const end = Date.now() + 10_000; !await what(); await Bun.sleep(50)) if (Date.now() > end) throw new Error(`Never: ${what}`); };
const picture = (name: string, color: string, size = '800x500') => Bun.$`ffmpeg -v error -y -f lavfi -i color=${color}:s=${size} -frames:v 1 -update 1 ${join(folder, name)}`;
const review = (more: object) => writeFile(join(folder, 'review.json'), JSON.stringify({ title: 'Todo app', 'Start page': { Old: 'old.png', 1: 'new.png', 2: 'new.png' }, ...more }));
/** The colour at a point, as [red, green, blue]. */
const pixel = async (file: string, x: number, y: number) => [...await Bun.$`ffmpeg -v error -i ${file} -vf crop=2:2:${x}:${y},scale=1:1,format=rgb24 -f rawvideo -`.arrayBuffer().then(raw => new Uint8Array(raw))];

const view = new Bun.WebView({ width: 1280, height: 800, backend: 'chrome' });
const page = <T>(script: string) => view.evaluate<T>(script);
async function draw(selector: string, from: [number, number], to: [number, number]) {
  const [x, y, w, h] = await page<[number, number, number, number]>(`(({ x, y, width, height }) => [x, y, width, height])(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`);
  const mouse = (type: string, [a, b]: [number, number]) => view.cdp('Input.dispatchMouseEvent', { type, x: x + a * w, y: y + b * h, button: 'left', buttons: 1, clickCount: 1, pointerType: 'mouse' });
  await mouse('mousePressed', from);
  for (let k = 1; k <= 10; k++) await mouse('mouseMoved', [from[0] + (to[0] - from[0]) * k / 10, from[1] + (to[1] - from[1]) * k / 10]);
  await mouse('mouseReleased', to);
}

const key = (name: string) => view.press(name);
const field = 'document.activeElement.matches("[data-input]")';
const chosen = () => page<string[]>('[...document.querySelectorAll("[data-pick][aria-pressed=true]")].map(e => e.dataset.pick)');
const waits = async (state: string) => until(() => page(`document.querySelector("[data-state]")?.innerText === ${JSON.stringify(state)}`));

let link = '';
beforeAll(async () => {
  await Promise.all([mkdir(folder), mkdir(join(home, 'config', 'video-review'), { recursive: true })]);
  await settings({});
  await Promise.all([picture('old.png', 'white'), picture('new.png', 'lime')]);
  await review({});
  link = await run('open', folder);
});
afterAll(async () => {
  view.close();
  for (const command of started) command.kill();
  // Asked by another version, the server stops itself.
  await fetch(`http://127.0.0.1:${port}/version`, { headers: { 'x-video-review': 'none' } }).catch(() => {});
  await rm(home, { recursive: true, force: true });
});

test('a waiting agent gets the line, the words and the picture, and its answer and its change reach the open page', async () => {
  const waiting = start('wait', folder);
  await view.navigate(link);
  await until(() => page('!!document.querySelector("[data-pencil]")'));
  expect(await page<string>('document.title')).toBe('Todo app');
  // A number is a choice, and undo takes the last thing back, choice or line.
  expect(await chosen()).toEqual([]);
  await key('2'); await key('1'); expect(await chosen()).toEqual(['1']);
  await key('z'); expect(await chosen()).toEqual(['2']);
  await key('1'); await key('d');
  await draw('.picture[aria-label$="1"]', [.1, .1], [.3, .1]); await draw('.picture[aria-label$="1"]', [.4, .5], [.6, .5]);
  const lines = () => page<number>('document.querySelectorAll(".page .grip").length');
  expect(await lines()).toBe(2);
  // In the field a letter is a letter; Esc gives the keys back.
  await view.press('Escape'); await key('z'); expect(await lines()).toBe(1);
  await key('z'); expect([await lines(), await chosen()]).toEqual([0, ['1']]);
  // The pen lifts, and the cursor is in the field beside the drawing.
  await draw('.picture[aria-label$="1"]', [.4, .5], [.6, .5]);
  expect(await page(`${field} && !!document.querySelector(".beside")`)).toBe(true);
  await view.type('Less space here');
  await page('document.querySelector("[data-gets]").click()');
  const shown = await page<string>('document.querySelector("[data-gets]").innerText'), part = await page<string>('[...document.querySelectorAll("[data-gets] svg")].at(-1).getAttribute("viewBox")');
  await view.press('Enter');
  const { marks: [mark, ...rest] } = JSON.parse(await text(waiting.stdout));
  expect(rest).toEqual([]);
  expect(mark).toMatchObject({ n: 1, item: 'Start page', version: '1', text: 'Less space here', picks: ['1'] });
  // What the page said it sends is what came: place, choice, and the same cut-out.
  expect(shown.split('\n').filter(Boolean)).toEqual([`${mark.item}, version ${mark.version}`, `Choice: ${mark.picks}`]);
  const { width, height } = await new Bun.Image(await readFile(mark.cutout)).metadata();
  expect([width, height]).toEqual(part.split(' ').slice(2).map(side => Math.floor(Number(side))) as [number, number]);
  // The line runs through the middle of the green picture, and nowhere else.
  const [line, beside] = [await pixel(mark.picture, 400, 249), await pixel(mark.picture, 400, 60)];
  expect([line[0]! > line[1]!, beside[0]! < 60, beside[1]! > 200]).toEqual([true, true, true]);

  await waits('Agent has it');
  await run('reply', folder, '1', 'Done, 8 px now.');
  await until(() => page('document.querySelector("[data-reply]")?.textContent === "Done, 8 px now." && !document.querySelector("[data-state]")'));
  // A second item brings the names to a page that began with one.
  await page('window.same = true');
  await review({ Counter: { 1: 'counter.html' } }); await writeFile(join(folder, 'counter.html'), '<label>Hide done <input type="checkbox"></label><p id="n"></p><script>n.textContent = "2 open"</script>');
  await until(() => page('document.querySelectorAll("[data-tab]").length === 2 && window.same'));
}, 60_000);

test('the page says whether an agent has a mark, and one that got no answer goes to the next agent', async () => {
  const dead = start('wait', folder);
  await until(async () => /"state":null/.test(await page<string>(`new Promise(done => { const all = new EventSource("events"); all.onmessage = ({ data }) => { all.close(); done('"state":null' + data); }; })`)));
  dead.kill('SIGKILL'); await dead.exited;
  await page('document.querySelector("[data-tab=\'Start page\']").click(), document.querySelector("[data-input]").focus()');
  await view.type('Bigger title'); await key('Enter');
  await waits('Kept for later');
  const { marks: [mark] } = JSON.parse(await run('wait', folder));
  expect(mark).toMatchObject({ n: 2, text: 'Bigger title' });
  await waits('Agent has it');
  const long = new Date(Date.now() - 21 * 60_000);
  await utimes(join(folder, '.feedback', '2.json'), long, long);
  await waits('Kept for later');
  expect(JSON.parse(await run('wait', folder)).marks).toEqual([mark]);
  // An answer that comes too late still ends it.
  await utimes(join(folder, '.feedback', '2.json'), long, long);
  await waits('Kept for later');
  await run('reply', folder, '2', 'Done.');
  // A choice alone gets no answer, so its line goes once an agent has it.
  await key('2'); await key('Enter');
  await waits('Kept for later');
  expect(JSON.parse(await run('wait', folder)).marks).toMatchObject([{ n: 3, text: '' }]);
  await until(() => page('!document.querySelector("[data-state]")'));
  await expect(run('reply', folder, '3', 'Done.')).rejects.toThrow('Mark 3 is a choice alone');
}, 30_000);

test('a text shows its headings, and the old wording can be read on its own', async () => {
  await Promise.all([writeFile(join(folder, 'old.md'), '# Welcome\n\nThis application allows you to manage your tasks.'), writeFile(join(folder, 'new.md'), '# Welcome\n\nWrite down what you have to do today.')]);
  await review({ Welcome: { Old: 'old.md', 1: 'new.md' } });
  await until(() => page('!!document.querySelector("[data-tab=Welcome]")'));
  await page('document.querySelector("[data-tab=Welcome]").click()');
  expect(await page<string>('document.querySelector("[role=heading]").innerText')).toBe('Welcome');
  expect(await page<string>('document.querySelector("aside del").innerText')).toBe('This application allows … manage your tasks');
  expect(await page<string>('document.body.innerText')).toContain('Write down what you have to do today.');
  await review({});
}, 20_000);

test('feedback on the tool reaches the command of a server that began without one', async () => {
  const told = join(home, 'told.json');
  expect(await page('!!document.querySelector("[data-feedback]")')).toBe(false);
  await settings({ feedback: `cat > '${told}'` });
  await view.navigate(await run('open', folder));
  await until(() => page('!!document.querySelector("[data-feedback]")'));
  await key('g'); await view.type('Show the answer beside the line'); await key('Enter');
  await until(() => page('!document.querySelector(".ask").matches(":popover-open")'));
  expect(await Bun.file(told).json()).toMatchObject({ text: 'Show the answer beside the line', item: 'Start page', errors: [] });
  await settings({ feedback: 'exit 1' });
  await key('g'); await view.type('Lost'); await key('Enter');
  await until(() => page('document.querySelector(".ask [role=alert]")?.textContent === "Not sent"'));
  await settings({});
}, 30_000);

test('a mark sent while nobody waits is kept, given once, and not doubled when the page sends it again', async () => {
  const send = (id: string) => fetch(`${link}marks`, { method: 'POST', headers: { origin: new URL(link).origin }, body: JSON.stringify([{ id, item: 'Start page', version: 'Old', text: id, quote: null, picks: null, strokes: [] }]) });
  for (const id of ['a', 'a', 'b']) expect((await send(id)).status).toBe(200);
  // Two agents wait, and each mark goes to one of them.
  const both = [start('wait', folder), start('wait', folder)].map(command => text(command.stdout));
  await Promise.race(both);
  // Frees the one that got none.
  await send('c');
  const given = (await Promise.all(both)).flatMap(out => (JSON.parse(out).marks as { text: string }[]).map(mark => mark.text));
  expect(given.filter(words => words !== 'c').sort()).toEqual(['a', 'b']);
  // Each agent may have got one, and then this is still there.
  if (!given.includes('c')) await run('wait', folder);
  await expect(run('reply', folder, '9', 'Done.')).rejects.toThrow('There is no mark 9. The last is 6.');
}, 20_000);

test('what the agent changes meanwhile moves nothing the person said, drew or saw', async () => {
  const items = { Page: { 1: 'page.html' }, Drawn: { Old: 'old.png', 1: 'drawn.png' }, Words: { Old: 'words-old.md', 1: 'words.md', 2: 'words-2.md' } }, write = (name: string, words: string) => writeFile(join(folder, name), words);
  const go = (item: string) => page(`document.querySelector("[data-tab=${item}]").click()`), note = async (words: string) => { await page('document.querySelector("[data-input]").focus()'); await view.type(words); };
  const sent = async () => (JSON.parse(await run('wait', folder)) as { marks: { text: string; quote: string; picture: string }[] }).marks;
  await Promise.all([write('page.html', '<style>body { background: lime }</style>'), picture('drawn.png', 'lime'), write('words-old.md', 'Alpha.\n\nBravo is here.'), write('words.md', 'Alpha.\n\nBrand new.\n\nBravo is here.'), write('words-2.md', 'Alpha.\n\nBravo is here now.')]);
  await review({ ...items, Long: { 1: 'new.png', 2: 'new.png', 3: 'new.png' } });
  await until(() => page('!!document.querySelector("[data-tab=Long]")'));

  // A line and a choice stay when another item loses versions, and the line keeps its spot on a picture that ends sooner.
  await key('Escape'); await go('Drawn'); await key('1'); await key('d'); await draw('.picture[aria-label$="1"]', [.4, .5], [.6, .5]);
  await picture('drawn.png', 'lime', '800x400'); await review(items);
  await until(() => page('!document.querySelector("[data-tab=Long]") && [...document.querySelectorAll(".picture img")].some(e => e.naturalHeight === 400)'));
  expect([await page<number>('document.querySelectorAll(".page .grip").length'), await chosen()]).toEqual([1, ['1']]);
  await key('Enter');
  const [line] = await sent(); expect(line).toMatchObject({ item: 'Drawn', picture: expect.any(String) });
  const [red, green] = await pixel(line!.picture, 400, 249);
  expect(red).toBeGreaterThan(green!);

  // A note stays with the paragraph and version it was typed on. Where that does not show it lies alone, and never becomes part of another.
  const noted = () => page<number[]>('[...document.querySelectorAll("[data-para]")].flatMap((p, k) => p.dataset.noted === "true" ? [k] : [])'), alone = () => page<string[]>('[...document.querySelectorAll("button.mine")].map(e => e.innerText)');
  await go('Words'); await page('document.querySelectorAll("[data-para]")[1].click()'); await note('drop this'); await key('Escape');
  await key('2'); expect([await noted(), await alone()]).toEqual([[], ['drop this']]);
  await page('document.querySelectorAll("[data-para]")[1].click()'); await note('too long'); await key('Escape');
  await write('words-2.md', 'Alpha.'); await until(async () => (await alone()).join() === 'drop this,too long');
  await page('document.querySelectorAll("button.mine")[1].click()'); await note('!'); await key('Escape');
  await write('words-2.md', 'New.\n\nAlpha.\n\nBravo is here now.'); await until(async () => `${await noted()}` === '2');
  await key('s');
  expect(await sent()).toMatchObject([{ version: '1', quote: 'Brand new.', text: 'drop this' }, { version: '2', quote: 'Bravo is here now.', text: 'too long!' }]);

  // A broken page never shows, so the last good one is sent, and so is what was written while it went.
  await go('Page'); await until(() => page('document.querySelector(".live i").style.clipPath'));
  await write('page.html', '<style>body { background: red }</style><script>nothing.here()</script>');
  await until(() => page('!!document.querySelector("iframe.off")')); await Bun.sleep(500);
  await note('first'); await page('document.querySelector("[data-send]").click(), document.querySelector("[data-tab=Words]").click()'); await note('second'); await key('Enter');
  const both = await sent(); if (both.length < 2) both.push(...await sent());
  expect(both).toMatchObject([{ text: 'first', picture: expect.any(String) }, { text: 'second' }]);
  const [r, g] = await pixel(both[0]!.picture, 600, 600);
  expect(g).toBeGreaterThan(r!);

  // A double press sends once, and not what is being written after it.
  await go('Page'); await note('third'); await page('document.querySelector("[data-send]").click(), document.querySelector("[data-send]").click()');
  await go('Words'); await note('four'); expect(await sent()).toMatchObject([{ text: 'third' }]);
  await Bun.sleep(500); await note('th'); await key('Enter');
  expect(await sent()).toMatchObject([{ text: 'fourth' }]);
}, 60_000);

test('the agent gets the version and the state that the person saw', async () => {
  const write = (name: string, words: string) => writeFile(join(folder, name), words), go = (item: string) => page(`document.querySelector("[data-tab=${item}]").click()`);
  const sent = async () => (JSON.parse(await run('wait', folder)) as { marks: { version: string; picture: string }[] }).marks, lines = () => page<number>('document.querySelectorAll(".page .grip").length');
  await Promise.all([write('one.md', 'First.'), write('two.md', 'Second.'), write('press.html', '<body style="background: red"><button onclick="document.body.style.background = &quot;lime&quot;">Run</button></body>')]);
  await review({ Plain: { 1: 'one.md', 2: 'two.md' }, Stay: { Old: 'old.png', 1: 'new.png', best: 'Old' }, Press: { 1: 'press.html' }, Two: { 1: 'new.png', 2: 'new.png' } });
  await run('open', folder); await until(() => page('!!document.querySelector("[data-tab=Two]")')); await key('Escape');

  // Without an old version each text is only itself, and the suggestion may be the old version.
  const words = () => page<string>('document.querySelector("[data-para]").innerText');
  await go('Plain'); expect(await words()).toBe('First.'); await key('2'); expect(await words()).toBe('Second.'); await key('z');
  await go('Stay'); expect(await page<string>('document.querySelector("[data-shows=true]").dataset.pick')).toBe('0');

  // What the person did in a page is in the picture, also when they turned to another item before they sent.
  await go('Press'); await until(() => page('document.querySelector(".live i").style.clipPath'));
  await draw('.live', [.05, .1], [.05, .1]); await Bun.sleep(300);
  await page('document.querySelector("[data-input]").focus()'); await view.type('Like this'); await Bun.sleep(300); await go('Plain'); await key('Escape'); await key('s');
  const [red, green] = await pixel((await sent())[0]!.picture, 900, 900); expect(green).toBeGreaterThan(red!);

  // The same line on another version, drawn while the first is on its way, is another line.
  await page('window.fetch = (now => (...all) => new Promise(done => setTimeout(done, 1500)).then(() => now(...all)))(fetch), 0');
  await go('Two'); await key('1'); await key('d'); await draw('.picture[aria-label$="1"]', [.4, .5], [.6, .5]); await key('Enter');
  await key('Escape'); await key('2'); await key('d'); await draw('.picture[aria-label$="2"]', [.4, .5], [.6, .5]);
  expect(await sent()).toMatchObject([{ version: '1' }]); await until(() => page('!!document.querySelector("[data-state]")')); expect(await lines()).toBeGreaterThan(0);
  await key('Enter'); expect(await sent()).toMatchObject([{ version: '2' }]);
  await page('location.reload()'); await until(() => page('!!document.querySelector("[data-tab=Two]")')); await review({});
}, 60_000);

test('an open page shows a folder that was deleted and made again', async () => {
  await rm(folder, { recursive: true }); await mkdir(folder);
  await Promise.all([picture('old.png', 'white'), picture('new.png', 'lime')]); await review({ title: 'Made again' });
  await run('open', folder);
  await until(() => page('document.title === "Made again"'));
}, 20_000);

test('only this page can send, only this machine is asked, and nothing beside the review is served', async () => {
  const { origin, pathname } = new URL(link);
  const status = async (path: string, init?: RequestInit) => (await fetch(origin + path, init)).status;
  expect(await status(pathname)).toBe(200);
  expect(await status(pathname, { headers: { host: `evil.example:${port}` } })).toBe(403);
  for (const headers of [{}, { origin: 'https://evil.example' }, { origin: 'null' }, { origin: 'http://127.0.0.1:1' }] as Record<string, string>[])
    expect(await status(`${pathname}marks`, { method: 'POST', headers, body: '[]' })).toBe(403);
  for (const path of ['review.json', '.feedback/1.json', 'old.png', '..%2f..%2fold.png', '%2e%2e/%2e%2e/etc/passwd'])
    expect(await status(pathname + path)).toBe(404);
  expect((await fetch(`${link}data.js`)).headers.get('cross-origin-resource-policy')).toBe('same-origin');

  // A proxy's header is asked for from the next request on, and a slip in the settings opens nothing.
  await settings({ proxy: 'https://review.example X-User: me' });
  expect(await status(pathname)).toBe(403);
  expect(await status(pathname, { headers: { host: 'review.example', 'x-user': 'me' } })).toBe(200);
  expect(await run('open', folder)).toBe(`https://review.example${pathname}`);
  await settings({ proxy: 'https://review.example' });
  expect(await status(pathname)).toBe(500);
  await expect(run('open', folder)).rejects.toThrow('proxy has to look like');
  await settings({});

  await writeFile(join(home, 'secret.png'), await readFile(join(folder, 'old.png')));
  await symlink(join(home, 'secret.png'), join(folder, 'link.png'));
  for (const file of ['link.png', '../secret.png']) {
    await review({ Secret: { 1: file } });
    await expect(run('open', folder)).rejects.toThrow(`review.json:1: ${file} lies outside the folder`);
  }
}, 20_000);

test('a fault is named by file and line', async () => {
  const other = join(home, 'faults'), wrong = async (json: string, html = '<p>Fine</p>') => {
    await mkdir(other, { recursive: true });
    await Promise.all([writeFile(join(other, 'review.json'), json), writeFile(join(other, 'a.html'), html)]);
    return run('open', other).then(() => 'opened', error => (error as Error).message.trim().replace(`video-review: ${other}/`, ''));
  };
  const good = '{ "title": "Todo app",\n  "Start": { "1": "a.html" } }';
  expect(await wrong('{ "title": "Todo app",\n\n  "Start" { "1": "a.html" } }')).toStartWith('review.json:3: ');
  expect(await wrong('{ "title": "Todo app",\n  "Start": {\n "1": "a.html",\n "bset": "1" } }')).toBe('review.json:4: "bset" is neither a version (Old, 1, 2, 3) nor one of icon, view, best, name');
  expect(await wrong(good, '<h1>Today</h1>\n<script>\nlet a = ;</script>')).toBe('a.html:3: Unexpected token');
  expect(await wrong(good, '<div>\n<ol><li>One</div>')).toBe('a.html:2: <ol> is not closed before </div>');
  expect(await wrong(good)).toBe('opened');
}, 20_000);
