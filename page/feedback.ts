import { signal } from '@preact/signals';
import { items, review, versions } from './data';
import { at, large, pick, post, shown, theme } from './store';
import { view } from './view';

/* Feedback on this page itself, for whoever makes it. It has its own words and its own address, and nothing of the review changes. */
/** A short hash of the source, from build.ts. */
declare const BUILD: string;
const errors: string[] = [], last: string[] = [];
const add = (list: string[], what: string, most: number) => { list.push(what); if (list.length > most) list.shift(); };
/** Notes the name of a key or button that did something, never what was typed. */
export const did = (what: string) => add(last, what, 10);
addEventListener('error', e => add(errors, `${e.message} ${e.lineno}:${e.colno}`, 3));
addEventListener('unhandledrejection', e => add(errors, `${e.reason}`, 3));

/** What one needs to see the same, taken when the field opens. Null: closed. */
export const along = signal<Record<string, string | number | boolean | null | string[]> | null>(null);
export const told = signal<'sent' | 'failed' | null>(null);
const collect = () => {
  const i = at.value;
  return { review, item: items[i]!.name, version: versions[shown(i)]!, choice: versions[pick(i) ?? -1] ?? null, view: view(i), large: !!large.value, window: `${innerWidth}x${innerHeight}`, ratio: devicePixelRatio, theme: theme(), language: navigator.language, browser: navigator.userAgent, build: BUILD, errors: [...errors], last: [...last] };
};
const form = () => document.querySelector<HTMLFormElement>('.ask')!;
/** The browser puts the cursor in, closes it on Esc or a press elsewhere, and gives the focus back. */
export const ask = () => form().showPopover();
export const toggled = (e: ToggleEvent) => { along.value = e.newState === 'open' ? collect() : null; if (along.value) told.value = null; };
export async function tell(field: HTMLTextAreaElement) {
  const { value } = field, text = value.trim(); if (!text) return;
  const answer = await post('feedback', JSON.stringify({ text, ...along.value }));
  if (!answer?.ok) { told.value = 'failed'; return; }
  if (field.value === value) { field.value = ''; form().hidePopover(); }
  told.value = 'sent'; setTimeout(() => { told.value = null; }, 2000);
}
