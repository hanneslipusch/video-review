import { signal } from '@preact/signals';
import type { Data, Item, Run, Size } from './types';

/** `bring` loads a script, from index.html. */
declare global { var DATA: Data; var bring: (src: string, then: () => void) => void }

/** The server takes feedback on this page itself: `<meta name="feedback">`. */
export const wanted = !!document.querySelector('meta[name=feedback]');
/** The page lies at /<review>/. */
export const review = location.pathname.split('/')[1]!, versions: string[] = [], items: Item[] = [];
/** Which data the page shows. Whoever asks about an item hears of its change. */
export const now = signal('');
/** Takes in window.DATA, at the start and whenever the agent changed a file. */
export function take() {
  for (const it of DATA.items) for (const c of it.cells) if (c.html) { c.html = DATA.frame + c.html; if (it.small && innerWidth < 600) c.size = it.small; }
  versions.splice(0, 99, ...DATA.versions); items.splice(0, items.length, ...DATA.items); now.value = DATA.at;
}
take();
/** The last page of a version that stood on the screen, by item and number: a broken one never takes its place. */
export const stood = new Map<string, string>();
/** The versions that have a file. */
export const kinds = (item: Item) => (now.value, item.cells.flatMap((c, n) => c.same ? [] : [n]));
export const pictured = (item: Item) => (now.value, item.cells.some(c => c.size));
/** One size that holds every version, so no picture moves when another shows and a missing one leaves its place. */
export const sizeOf = (item: Item) => [0, 1].map(k => Math.max(...item.cells.map(c => c.size?.[k as 0 | 1] ?? 0))) as Size;

/** One side of a changed paragraph: version 0 without what came, any other without what went. */
export const side = (runs: Run[], n: number) => runs.filter(r => r[0] !== (n ? -1 : 1));
export const plain = (runs: Run[]) => runs.map(r => r[1]).join('').trim();
/** Whether a quote is this paragraph, in either wording. */
export const about = (words: string | null, runs: Run[]) => [0, 1].some(n => words === plain(side(runs, n)));
