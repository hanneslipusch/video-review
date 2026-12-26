import { batch, computed, effect, signal, type ReadonlySignal, type Signal } from '@preact/signals';
import { about, items, kinds, now, pictured, plain, review, side, take, versions } from './data';
import { cellOf, laid, pictures, scaled } from './shot';
import type { Item, Mark, Point, Size, View } from './types';

/** One move of the pen on a version of that size: more than one line where it left the picture and came back. */
type Stroke = { n: number; size: Size; lines: Point[][] };
/** `k` is the paragraph it was typed for, `words` how that read, `n` the version on the screen at that moment. */
type Note = { k: number | null; n: number; words: string | null; text: string };
/** What a person did at one item and has not sent. `did` holds each line and each choice (a version's number) in order, so the last can be taken back; `on` is the paragraph the field belongs to, `view` how they want to see it. A changed file rewrites none of this: only where it shows is worked out anew. */
type Draft = { id: string; notes: Note[]; on: number | null; did: (Stroke | number)[]; view?: View };

const KEY = `video-review/${review}`, uid = () => `${Date.now()}-${Math.random()}`;
const read = <T>(key: string): T | null => JSON.parse(localStorage.getItem(key) ?? 'null');
/** A value that outlives the page. Other open tabs learn only what was sent, from the stream. */
function kept<T>(name: string, start: (old: T | null) => T): Signal<T> {
  const key = `${KEY}/${name}`, value = signal(start(read<T>(key)));
  effect(() => localStorage.setItem(key, JSON.stringify(value.value)));
  return value;
}

/** What stands there before you choose: the suggestion. */
export const first = (i: number) => items[i]!.best || kinds(items[i]!).find(n => n) || 0;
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

const place = (name: string) => versions.indexOf(name);
export const drafts: Signal<Draft>[] = [], notes: ReadonlySignal<Mark[]>[] = [], unsent: ReadonlySignal<Mark[]>[] = [];
const sentPick = (i: number) => { const n = place(notes[i]!.value.findLast(m => m.picks)?.picks?.[0] ?? ''); return kinds(items[i]!).includes(n) ? n : undefined; };
const lastPick = (i: number) => drafts[i]!.value.did.findLast(d => typeof d === 'number');
/** What a person chose: the last number they pressed. The agent's suggestion is never in here. */
export const pick = (i: number) => lastPick(i) ?? sentPick(i);
/** The lines nobody has yet. */
export const inked = (i: number) => drafts[i]!.value.did.filter(d => typeof d === 'object');
/** What shows; a note typed now belongs to it. */
export const shown = (i: number) => large.value?.n ?? turned.value?.n ?? pick(i) ?? first(i);
/** The version that stands beside the first one. */
export const right = (i: number) => [large.value?.n, turned.value?.beside, pick(i), first(i), ...kinds(items[i]!)].find(n => n !== undefined && n !== old(i)) ?? old(i);
/** What is on the screen now, where one version shows and where it stands beside the first. */
export const seen = (i: number) => held.value ? old(i) : shown(i);
export const seenRight = (i: number) => held.value ? old(i) : right(i);
/** The paragraphs of a text, each with both wordings. */
export const paragraphs = (i: number) => items[i]!.cells[right(i)]?.text ?? items[i]!.cells[0]?.text ?? [];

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
  return out.map(({ n, ...part }, k) => ({ size: item.cells[n]?.size, ...part, id: [id, k, n, chosen, part.text, part.strokes].join('/'), item: item.name, version: versions[n] ?? `${n}`, theme: theme(), picks: k || chosen === undefined ? null : [versions[chosen]!] }));
};
export const theme = () => matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light';
const blank = (): Draft => ({ id: uid(), notes: [], on: null, did: [] });
const saved = new Map<string, Signal<Draft>>();
const keep = (name: string) => { const draft = saved.get(name) ?? kept<Draft>(`draft/${name}`, old => old ?? blank()); saved.set(name, draft); return draft; };
const there = (i: number, what: Stroke | number) => kinds(items[i]!).includes(typeof what === 'number' ? what : what.n);
/** A note finds its paragraph again by its words, the nearest one no other note has. Without one it stands in the field for the whole item. A line and a choice go only with their version. */
const fit = (draft: Draft, i: number): Draft => {
  const taken = new Set<number>(), notes = draft.notes.map(x => {
    if (x.k === null) return x;
    const all = x.n && items[i]!.cells[x.n]?.text || paragraphs(i), far = (k: number) => Math.abs(k - x.k!);
    const k = [...all.keys()].filter(k => about(x.words, all[k]!) && !taken.has(k)).sort((a, b) => far(a) - far(b))[0] ?? null;
    if (k !== null) taken.add(k);
    return { ...x, k };
  });
  // The field stays with the note it shows.
  const on = notes[draft.notes.findIndex(x => x.k === draft.on)];
  return { ...draft, notes: on ? [on, ...notes.filter(x => x !== on)] : notes, on: on?.k ?? null, did: draft.did.filter(d => there(i, d)) };
};
/** By name, so an item keeps what is yours wherever the agent moves it. */
const own = () => {
  drafts.length = notes.length = unsent.length = 0;
  items.forEach((item, i) => {
    const draft = drafts[i] = keep(item.name);
    notes[i] = computed(() => marks.value.filter(m => m.item === item.name)); unsent[i] = computed(() => mine(item, i));
    draft.value = fit(draft.value, i);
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
/** The note in the field: every paragraph has its own. */
export const note = (i: number) => { const { notes, on } = drafts[i]!.value; return notes.find(x => x.k === on)?.text ?? ''; };
const blankNote = (i: number, k: number | null): Note => { const n = shown(i); return { k, n, words: k === null ? null : plain(side(paragraphs(i)[k] ?? [], n)) || null, text: '' }; };
export const write = (i: number, text: string) => {
  // Begun on one wording, it stays with that and its version.
  const { notes, on } = drafts[i]!.value, was = notes.find(x => x.k === on), next = { ...was?.text && was.words ? was : blankNote(i, on), text };
  set(i, { notes: (was ? notes.map(x => x === was ? next : x) : [...notes, next]).filter(x => x.text || x.k !== null) });
};
/** The field belongs to a paragraph from now on. Its words are kept at once, so it is found again even before you write. */
export const quote = (i: number, on: number | null) => {
  const notes = drafts[i]!.value.notes.filter(x => x.text);
  set(i, { on, notes: on === null || notes.some(x => x.k === on) ? notes : [...notes, blankNote(i, on)] });
};
/** What was taken back, until you do something new. */
const gone = new Map<string, Draft['did']>();
/** Adds a line or a choice; its version shows. */
const add = (i: number, what: Stroke | number) => batch(() => { set(i, { did: [...drafts[i]!.value.did, what] }); look(typeof what === 'number' ? what : what.n); });
export const record = (i: number, what: Stroke | number) => { gone.delete(items[i]!.name); add(i, what); };
/** A number, its words, its key, a swipe: the version shows and is your choice. The chosen one again only shows. */
export const press = (i: number, n: number) => { if (n === pick(i)) look(n); else record(i, n); };
export const erase = (i: number, what = drafts[i]!.value.did.at(-1)) => batch(() => {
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
    const lines = new Set(out.flatMap(m => m.strokes.map(String))), had = ({ size, lines: own }: Stroke) => out.some(m => m.size && scaled(own, m.size[0] / size[0]).every(line => lines.has(String(line)))), notes = d.notes.filter(x => !out.some(m => m.quote === x.words && m.text === x.text.trim()));
    set(i, { id: uid(), notes, on: notes.some(x => x.k === d.on) ? d.on : null, did: d.did.filter((s, k) => typeof s === 'number' ? s === chosen && k === d.did.lastIndexOf(s) : !had(s)) });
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
