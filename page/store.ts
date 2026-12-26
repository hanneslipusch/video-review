import { batch, computed, effect, signal, type ReadonlySignal, type Signal } from '@preact/signals';
import { items, kinds, now, pictured, plain, review, side, take, versions } from './data';
import { capture, cellOf, laid, pictures, scaled } from './shot';
import type { Item, Mark, Point, Run, Size, View } from './types';

/** One move of the pen on a version of that size: more than one line where it left the picture and came back. */
type Stroke = { n: number; size: Size; lines: Point[][] };
/** As typed: `k` is the paragraph's place and `words` how it read in version `n`, the one on the screen at that moment. The note for the whole item has the id '' and no words. Only the person changes one; `places` says where it stands. */
export type Note = { id: string; n: number; k: number; words: string | null; text: string };
/** What a person did at one item and has not sent. `did` holds each line and each choice (a version's number) in order, so the last can be taken back; `on` is the note in the field, `view` how they want to see it. A changed file rewrites none of this: only where it shows is worked out anew. */
type Draft = { id: string; notes: Note[]; on: string; did: (Stroke | number)[]; view?: View };

const KEY = `video-review/${review}`, uid = () => `${Date.now()}-${Math.random()}`;
const read = <T>(key: string): T | null => JSON.parse(localStorage.getItem(key) ?? 'null');
/** A value that outlives the page. Other open tabs learn only what was sent, from the stream. */
function kept<T>(name: string, start: (old: T | null) => T): Signal<T> {
  const key = `${KEY}/${name}`, value = signal(start(read<T>(key)));
  effect(() => localStorage.setItem(key, JSON.stringify(value.value)));
  return value;
}

/** What stands there before you choose: the suggestion. */
export const first = (i: number) => items[i]!.best ?? kinds(items[i]!).find(n => n) ?? 0;
/** What stands on the left of a pair and shows while you hold: the old version, without one the first. */
export const old = (i: number) => kinds(items[i]!)[0] ?? 0;
/** What the agent has. */
const marks = kept<Mark[]>('marks', old => old ?? []);
const find = (name: string | null) => Math.max(0, items.findIndex(i => i.name === name));
export const at = signal(find(read(KEY)));
effect(() => localStorage.setItem(KEY, JSON.stringify(items[at.value]!.name)));

export const pencil = signal(false);
/** The cursor is in the note field, and all that will be sent is open under it or under the field for feedback. */
export const writing = signal(false), opened = signal(false);
/** The old version shows for as long as you hold a picture or press Space. It changes nothing. */
export const held = signal(false);
/** What shows, until you leave the page, and what stands beside the old version meanwhile. It differs from the choice only before one, and after a line on the other picture of a pair. */
const turned = signal<{ n: number; beside: number } | null>(null);
/** The large view may open on another version than the page shows. Closing it brings that one back, unless you chose there. */
export const large = signal<{ n: number; mark?: Mark | undefined; spot?: Point | undefined } | null>(null);

const place = (name: string) => versions.indexOf(name), called = (n: number) => versions[n] ?? `${n}`;
export const drafts: Signal<Draft>[] = [], notes: ReadonlySignal<Mark[]>[] = [], unsent: ReadonlySignal<Mark[]>[] = [];
const sentPick = (i: number) => { const n = place(notes[i]!.value.findLast(m => m.picks)?.picks?.[0] ?? ''); return kinds(items[i]!).includes(n) ? n : undefined; };
const there = (i: number, what: Stroke | number) => kinds(items[i]!).includes(typeof what === 'number' ? what : what.n);
/** What can show: a line or a choice whose version is gone waits until that returns. */
export const done = (i: number) => drafts[i]!.value.did.filter(d => there(i, d));
const lastPick = (i: number) => done(i).findLast(d => typeof d === 'number');
/** What a person chose: the last number they pressed. The agent's suggestion is never in here. */
export const pick = (i: number) => lastPick(i) ?? sentPick(i);
/** The lines nobody has yet. */
export const inked = (i: number) => done(i).filter(d => typeof d === 'object');
/** What shows; a note typed now belongs to it. */
export const shown = (i: number) => large.value?.n ?? turned.value?.n ?? pick(i) ?? first(i);
/** The version that stands beside the first one. */
export const right = (i: number) => [large.value?.n, turned.value?.beside, pick(i), first(i), ...kinds(items[i]!)].find(n => n !== undefined && n !== old(i)) ?? old(i);
/** What is on the screen now, where one version shows and where it stands beside the first. */
export const seen = (i: number) => held.value ? old(i) : shown(i);
export const seenRight = (i: number) => held.value ? old(i) : right(i);
/** The paragraphs of a text, each with both wordings where there is an old one. */
export const paragraphs = (i: number) => items[i]!.cells[old(i) ? seen(i) : right(i)]?.text ?? [];
/** The note at each paragraph on the screen: the nearest that reads in the note's version as it did then. In a version that does not show, a paragraph is the one it shares a wording with. A note missing here stands nowhere. */
export const places = (i: number) => {
  const at = new Map<number, Note>(), all = paragraphs(i), same = (a: Run[], b: Run[], n: number) => [0, n].some(s => plain(side(a, s)) && plain(side(a, s)) === plain(side(b, s)));
  for (const note of drafts[i]!.value.notes) if (note.words) {
    const { n, words } = note, own = items[i]!.cells[n]?.text, reads = (runs: Run[]) => plain(side(!n || own === all ? runs : own?.find(o => same(o, runs, n)) ?? [], n));
    const k = [...all.keys()].filter(k => !at.has(k) && reads(all[k]!) === words).sort((a, b) => Math.abs(a - note.k) - Math.abs(b - note.k))[0];
    if (k !== undefined) at.set(k, note);
  }
  return at;
};

/** The choice the agent does not have yet. */
const newPick = (i: number) => { const n = lastPick(i); return n === sentPick(i) ? undefined : n; };
/** The agent has your pick or your note. */
const settled = (i: number) => sentPick(i) !== undefined || notes[i]!.value.some(m => m.text || m.strokes.length);
/** Everything you did on one item and nobody has yet. A note goes with the lines on the version it was typed for. */
const mine = (item: Item, i: number): Mark[] => {
  type Part = { n: number; text: string; quote: string | null; strokes: Point[][]; size?: Size };
  const { id, notes } = drafts[i]!.value, chosen = newPick(i);
  const out = notes.filter(x => x.text.trim()).map((x): Part => ({ n: x.n, text: x.text.trim(), quote: x.words, strokes: [] }));
  const blank = (n: number) => { const part: Part = { n, text: '', quote: null, strokes: [] }; out.push(part); return part; };
  for (const { n, size, lines } of inked(i)) {
    // A picture is sent as it is now, a page the agent wrote in the size it was drawn on.
    const { image, size: now } = item.cells[n]!, to = image ? now! : size, part = out.find(m => m.n === n && m.quote === null && `${m.size ?? to}` === `${to}`) ?? blank(n);
    part.size = to; part.strokes.push(...scaled(lines, to[0] / size[0]));
  }
  if (chosen !== undefined && !out.length) blank(chosen);
  return out.map(({ n, ...part }, k) => ({ size: item.cells[n]?.size, ...part, id: [id, k, n, chosen, part.text, part.strokes].join('/'), item: item.name, version: called(n), theme: theme(), picks: k || chosen === undefined ? null : [versions[chosen]!] }));
};
export const theme = () => matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light';
const blank = (): Draft => ({ id: uid(), notes: [], on: '', did: [] });
const saved = new Map<string, Signal<Draft>>();
const keep = (name: string) => { const draft = saved.get(name) ?? kept<Draft>(`draft/${name}`, old => old ?? blank()); saved.set(name, draft); return draft; };
/** By name, so an item keeps what is yours wherever the agent moves it. */
const own = () => {
  drafts.length = notes.length = unsent.length = 0;
  items.forEach((item, i) => {
    drafts[i] = keep(item.name);
    notes[i] = computed(() => marks.value.filter(m => m.item === item.name)); unsent[i] = computed(() => mine(item, i));
  });
};
own();
/** The agent has all of it. */
export const sent = (i: number) => settled(i) && !unsent[i]!.value.length;
/** Exactly this is sent. */
export const waiting = computed(() => (now.value, unsent.flatMap(marks => marks.value)));
/** The one of them with the lines on the version that shows: while you write, the field stands beside them. */
export const drawn = computed(() => writing.value ? waiting.value.find(m => m.item === items[at.value]!.name && m.version === versions[shown(at.value)] && laid(m.strokes, m.size, cellOf(m)).length) : undefined);
/** The next item where you did nothing yet. */
const next = () => items.map((_, k) => (at.value + 1 + k) % items.length).find(k => k !== at.value && !settled(k));
/** The one key: it sends everything you did anywhere, then goes to the next open item. Without either it rests. */
export const todo = computed(() => waiting.value.length ? 'send' : notes[at.value]!.value.length && next() !== undefined ? 'next' : 'idle');

export const set = (i: number, part: Partial<Draft>) => { drafts[i]!.value = { ...drafts[i]!.value, ...part }; };
/** The large view stays large on the next page. */
export const go = (i: number) => { if (items[i]) batch(() => { at.value = i; pencil.value = false; held.value = false; turned.value = null; if (large.value) { if (pictured(items[i]!)) large.value = { n: pick(i) ?? first(i) }; else shrink(); } }); };
const look = (n: number) => batch(() => { held.value = false; turned.value = { n, beside: n === old(at.value) ? right(at.value) : n }; if (large.value) large.value = { ...large.value, n }; });
export const step = (i: number, by: number) => { const all = kinds(items[i]!), to = all[all.indexOf(shown(i)) + by]; if (to !== undefined) press(i, to); };
/** The note in the field. */
export const note = (i: number) => { const { notes, on } = drafts[i]!.value; return notes.find(x => x.id === on); };
/** The one for the whole item goes with the version it is typed on, any other stays with its own. */
export const write = (i: number, text: string) => {
  const was = note(i), next = { ...was?.words ? was : { id: '', n: shown(i), k: 0, words: null }, text }, { notes } = drafts[i]!.value;
  set(i, { notes: (was ? notes.map(x => x === was ? next : x) : [...notes, next]).filter(x => x.text || x.words) });
};
/** The field belongs to this from now on: a paragraph, a note, or without either the whole item. */
export const quote = (i: number, to?: number | Note) => {
  const n = shown(i), was = typeof to === 'number' ? places(i).get(to) : to, next = was ?? (typeof to === 'number' ? { id: uid(), n, k: to, words: plain(side(paragraphs(i)[to]!, n)), text: '' } : undefined);
  set(i, { on: next?.id ?? '', notes: [...drafts[i]!.value.notes.filter(x => x.text || x === was), ...next && !was ? [next] : []] });
};
/** Out of the field, a note that stands nowhere lies with the loose ones. */
effect(() => { const i = at.value, x = note(i); if (!writing.value && x?.words && ![...places(i).values()].includes(x)) quote(i); });
/** What you write about is the page as you see it now. */
effect(() => { if (writing.value) capture(items[at.value]!, shown(at.value)); });
/** What was taken back, until you do something new. */
const gone = new Map<string, Draft['did']>();
/** Adds a line or a choice; its version shows. */
const add = (i: number, what: Stroke | number) => batch(() => { set(i, { did: [...drafts[i]!.value.did, what] }); look(typeof what === 'number' ? what : what.n); });
export const record = (i: number, what: Stroke | number) => { if (typeof what === 'object') capture(items[i]!, what.n); gone.delete(items[i]!.name); add(i, what); };
/** A number, its words, its key, a swipe: the version shows and is your choice. The chosen one again only shows. */
export const press = (i: number, n: number) => { if (n === pick(i)) look(n); else record(i, n); };
export const erase = (i: number, what = done(i).at(-1)) => batch(() => {
  if (what === undefined) return;
  const { did } = drafts[i]!.value; gone.set(items[i]!.name, [...gone.get(items[i]!.name) ?? [], what]); set(i, { did: did.toSpliced(did.lastIndexOf(what), 1) });
  if (typeof what === 'number') look(pick(i) ?? first(i));
});
/** The last thing you did goes, line or choice, or with `back` the last one gone returns. */
export const undo = (i: number, back: boolean) => { if (!back) return erase(i); const what = gone.get(items[i]!.name)?.pop(); if (what !== undefined && there(i, what)) add(i, what); };

/** What was sent and nobody confirmed. Whoever changes anything sends it themselves. */
const lost = kept<string | null>('lost', old => old);
export const failed = () => lost.value === JSON.stringify(waiting.value);
/** Null: no answer. */
export const post = (to: string, body: string) => fetch(to, { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: AbortSignal.timeout(15000) }).catch(() => null);
/** What is on its way, and whether you pressed again with more. */
let going = '', pressed = false;
/** Everything stays where it is until the agent has it. Without an answer it goes again by itself. */
async function send() {
  if (going) return;
  const out = waiting.value, body = going = JSON.stringify(out);
  const answer = await post('marks', JSON.stringify(await Promise.all(out.map(async mark => ({ ...mark, ...await pictures(mark) })))));
  going = '';
  if (answer?.ok) receive([...marks.value, ...out.filter(m => !marks.value.some(k => k.id === m.id))]);
  else { lost.value = body; again(); }
  if (pressed) { pressed = false; if (waiting.value.length) void send(); }
}
const again = () => setTimeout(() => { if (failed()) void send(); }, 3000);
/** What has arrived leaves its draft; what was added meanwhile stays. */
const receive = (all: Mark[]) => batch(() => {
  marks.value = all;
  drafts.forEach((draft, i) => {
    const d = draft.value, out = all.filter(m => m.id.startsWith(d.id)), chosen = newPick(i); if (!out.length) return;
    const had = ({ n, size, lines }: Stroke) => out.some(m => m.version === called(n) && m.size && scaled(lines, m.size[0] / size[0]).every(line => m.strokes.some(own => `${own}` === `${line}`))), notes = d.notes.filter(x => !out.some(m => m.version === called(x.n) && m.quote === x.words && m.text === x.text.trim()));
    set(i, { id: uid(), notes, on: notes.some(x => x.id === d.on) ? d.on : '', did: d.did.filter((s, k) => typeof s === 'number' ? s === chosen && k === d.did.lastIndexOf(s) : !had(s)) });
    if (i === at.value) pencil.value = false;
  });
});
/** Pressed again while one is on its way, it sends what came since as soon as that has arrived. */
export const act = () => { if (waiting.value.length) { if (going) pressed = going !== JSON.stringify(waiting.value); else void send(); } else if (todo.value === 'next') go(next()!); };
let stream: EventSource | undefined;
/** A new stream starts with everything the agent has, so a tab you come back to never builds on something old. */
const listen = () => {
  stream?.close(); stream = new EventSource('events');
  // It names the data every page should have, so one that slept catches up too.
  stream.addEventListener('own', e => { if (e.data !== now.value) bring(`data.js?${e.data}`, renew); });
  stream.onmessage = e => receive(JSON.parse(e.data) as Mark[]);
};
/** The agent changed something: the same place, the same choices, new data. */
const renew = () => batch(() => {
  const { name } = items[at.value]!, before = [...items], on = [shown(at.value), right(at.value)]; take();
  let to = name;
  // The same files under a new name: the item was renamed, and what is yours goes with it.
  for (const { name, cells } of items) {
    const from = before.findIndex(old => !items.some(it => it.name === old.name) && JSON.stringify(old.cells) === JSON.stringify(cells));
    if (from < 0 || before.some(old => old.name === name)) continue;
    const was = before.splice(from, 1)[0]!.name, draft = saved.get(was)!; keep(name).value = draft.value; draft.value = blank(); if (was === to) to = name;
  }
  own(); at.value = find(to);
  if (items[at.value]!.name !== to || on.some(n => !kinds(items[at.value]!).includes(n))) { turned.value = null; shrink(); }
});
listen(); again(); addEventListener('focus', listen);

/* The large view is one step in the history, so Back closes it as in every app on a phone. */
/** With a spot, as shares of the picture, it opens there at its real size. */
export const enlarge = (n: number, mark?: Mark, spot?: Point) => { if (large.value) return; held.value = false; large.value = { n, mark, spot }; history.pushState('large', ''); };
export const shrink = () => { if (large.value) { large.value = null; history.back(); } };
addEventListener('popstate', () => { large.value = null; });
