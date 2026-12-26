import { items, kinds, pictured, sizeOf } from './data';
import { phone } from './layout';
import { drafts, large, old, seen, seenRight, set } from './store';
import type { View } from './types';

/**
 * How item i shows: the person's word, else the agent's, else what suits. A wide picture that must be read whole flips, and so does one without an old one;
 * a tall page and a small picture can be read at half the width, so they stand beside the old one. A phone has room for no more than two, and what the agent drew for it fills it.
 */
export const view = (i: number): View => {
  const it = items[i]!, [W, H] = sizeOf(it), sized = (n: number) => it.cells[n]?.size, all = kinds(it), suits = !sized(0) || W > 1400 && W > H ? 'flip' : 'pair';
  if (!pictured(it) || all.length < 2 || phone() && (all.length !== 2 || !all.every(sized))) return 'flip';
  return phone() ? it.view ?? (it.small ? 'flip' : 'pair') : drafts[i]!.value.view ?? it.view ?? suits;
};
/** A laptop has both views for whatever has two pictures. */
export const swaps = (i: number) => !phone() && pictured(items[i]!) && kinds(items[i]!).length > 1;
export const swap = (i: number) => { if (!large.value && swaps(i)) set(i, { view: view(i) === 'pair' ? 'flip' : 'pair' }); };
/** The versions on the screen now. */
export const showing = (i: number) => large.value || view(i) === 'flip' ? [seen(i)] : [old(i), seenRight(i)];
