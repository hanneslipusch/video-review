import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Mark, Pictures } from './page/types';

// A folder's .feedback: 3.new.json is a mark no agent has, 3.json one an agent took at the file's time, 3.jpg and 3-cut.jpg its
// pictures, 3.reply the answer. A name says all there is to know, and a rename lets only one waiting agent have it.
type Entry = { n: number; taken: boolean; file: string };

const at = (folder: string, name = '') => join(folder, '.feedback', name);
function entries(folder: string): Entry[] {
  // Made only by what is sent, so a folder deleted while its page is open stays deleted.
  if (!existsSync(at(folder))) return [];
  return readdirSync(at(folder)).flatMap(name => { const [, n, fresh] = name.match(/^(\d+)(\.new)?\.json$/) ?? []; return n ? [{ n: Number(n), taken: !fresh, file: at(folder, name) }] : []; }).sort((a, b) => a.n - b.n);
}
const read = <T>(file: string, or: T): string | T => { try { return readFileSync(file, 'utf8'); } catch { return or; } };

/** How long an agent may take for its answer. Nothing tells whether it still lives, so after that the next one gets the mark. */
const LEASE = 20 * 60_000;
function lapse(folder: string) {
  for (const { n, taken, file } of entries(folder)) try {
    if (!taken || Date.now() - statSync(file).mtimeMs < LEASE || existsSync(at(folder, `${n}.reply`))) continue;
    const { text, strokes } = JSON.parse(readFileSync(file, 'utf8')) as Mark;
    // A choice alone needs no answer.
    if (text || strokes.length) renameSync(file, at(folder, `${n}.new.json`));
  } catch { /* Somebody else was faster. */ }
}

/** Every mark with its answer, for the page. Without one it says whether an agent has it or it is kept for the next; nothing while the one that waits is about to take it. */
export function marks(folder: string, waited: boolean): Mark[] {
  lapse(folder);
  return entries(folder).flatMap(({ n, taken, file }) => {
    // Between the listing and here it may get its other name.
    const reply = read(at(folder, `${n}.reply`), null), mark = read(file, '') || read(at(folder, `${n}.json`), '') || read(at(folder, `${n}.new.json`), '');
    return mark ? [{ ...JSON.parse(mark) as Mark, reply, state: reply !== null ? null : taken ? 'has' : waited ? null : 'kept' }] : [];
  });
}

/** Keeps what the page sent. It sends again when it heard no answer, so a mark already here is left out. */
export function add(folder: string, sent: (Mark & Pictures)[]) {
  mkdirSync(at(folder), { recursive: true });
  const here = new Set(marks(folder, true).map(mark => mark.id)), last = entries(folder).at(-1)?.n ?? 0;
  const fresh = sent.filter(mark => !here.has(mark.id)).map(({ picture, cutout, ...mark }, k) => {
    const n = last + 1 + k;
    for (const [name, url] of [[`${n}.jpg`, picture], [`${n}-cut.jpg`, cutout]] as const)
      if (url) writeFileSync(at(folder, name), Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
    writeFileSync(at(folder, `${n}.tmp`), JSON.stringify(mark));
    return n;
  });
  // All at once and last, so whoever waits finds them whole and together.
  for (const n of fresh) renameSync(at(folder, `${n}.tmp`), at(folder, `${n}.new.json`));
}

/** Blocks until the person has sent something nobody took yet, and takes it. */
export async function wait(folder: string) {
  for (;; await Bun.sleep(300)) {
    lapse(folder);
    if (entries(folder).every(entry => entry.taken)) continue;
    await Bun.sleep(100);
    const got = entries(folder).filter(entry => !entry.taken).flatMap(({ n, file }) => {
      try { utimesSync(file, new Date(), new Date()); renameSync(file, at(folder, `${n}.json`)); } catch { return []; }
      const { item, version, text, quote, picks, strokes, size, theme } = JSON.parse(readFileSync(at(folder, `${n}.json`), 'utf8')) as Mark;
      const names = readdirSync(at(folder)), picture = names.includes(`${n}.jpg`);
      return [{ n, item, version, text, quote, picks, theme,
        ...(picture && { picture: at(folder, `${n}.jpg`) }), ...(names.includes(`${n}-cut.jpg`) && { cutout: at(folder, `${n}-cut.jpg`) }),
        // Where the browser could not draw the picture, or a line lies below one that got shorter, the line itself says where it is.
        ...((!picture || strokes.some(line => line.every(([, y]) => y > size![1]))) && strokes.length && { strokes, size }) }];
    });
    if (got.length) return got;
  }
}

/** What broke in the agent's own pages while somebody looked at them, told once by takeFaults. */
export function addFault(folder: string, fault: string) {
  const lines = new Set([...read(at(folder, 'faults.txt'), '').split('\n').filter(Boolean), fault.replaceAll('\n', ' ')]);
  mkdirSync(at(folder), { recursive: true }); writeFileSync(at(folder, 'faults.txt'), [...lines].join('\n'));
}
export function takeFaults(folder: string) { const faults = read(at(folder, 'faults.txt'), ''); rmSync(at(folder, 'faults.txt'), { force: true }); return faults; }

export function reply(folder: string, n: string, text: string) {
  const all = entries(folder), entry = all.find(entry => String(entry.n) === n);
  if (!entry) throw new Error(`There is no mark ${n}.${all.length ? ` The last is ${all.at(-1)!.n}.` : ' Nothing was sent yet.'}`);
  const mark = JSON.parse(readFileSync(entry.file, 'utf8')) as Mark;
  if (!mark.text && !mark.strokes.length) throw new Error(`Mark ${n} is a choice alone, and the page shows no answer to one. Do what it says.`);
  writeFileSync(at(folder, `${n}.reply`), text);
  // An answer that came late still counts, so nobody gets the mark again.
  renameSync(entry.file, at(folder, `${n}.json`));
}
