import { signal } from '@preact/signals';
import { items, pictured, sizeOf, wanted } from './data';
import type { Item } from './types';

/** A part of a picture in its own pixels, and how wide it is shown. */
export type Part = { part: [x: number, y: number, w: number, h: number]; width: number };

const vv = visualViewport!, size = () => ({ w: root.clientWidth, h: innerHeight });
export const root = document.documentElement;
/** The window without the keyboard: pictures keep their size while you type. */
export const room = signal(size());
/** One column for one thumb. */
export const phone = () => room.value.w < 600;
export const field = () => document.querySelector<HTMLTextAreaElement>('[data-input]');
/** In the event itself, so a phone opens its keyboard. */
export const toField = () => { const f = field()!; f.focus({ preventScroll: true }); f.setSelectionRange(f.value.length, f.value.length); };
/** Nothing a key does moves, and nothing at all for whoever wants less motion. */
export const still = () => 'keys' in root.dataset || matchMedia('(prefers-reduced-motion: reduce)').matches;

/* The reading place: the first paragraph in view and how far it is scrolled. It survives a turn and another width. */
const paragraphs = () => [...document.querySelectorAll('[data-para]')], from = (k: number) => (paragraphs()[k] ?? root).getBoundingClientRect().top;
let place = { k: -1, y: 0 }, turning = false, put = -1;
export const top = () => { place = { k: -1, y: 0 }; scrollTo(0, 0); };
/** Only a hand changes the place, not the browser or `restore` during a turn. */
const remember = () => {
  if (typing() || turning || scrollY === put) return;
  const k = paragraphs().findIndex(e => e.getBoundingClientRect().bottom > 0);
  place = { k, y: from(k) };
};
const restore = () => { scrollBy(0, from(place.k) - place.y); put = scrollY; };
const typing = () => matchMedia('(pointer:coarse)').matches && !!document.activeElement?.matches('textarea');
/** While the keyboard is open, what you write about stands directly above the input. After a turn the reading place is back. */
export const settle = () => {
  if (!typing()) return turning && restore();
  if (document.activeElement !== field()) return;
  const line = document.querySelector('.grip'), e = document.querySelector('[data-para][aria-current=true]') ?? line ?? document.querySelector('[data-pick][aria-pressed=true]'), dock = document.querySelector('.dock');
  // A drawing in sight stays where it is, so the next stroke finds its place.
  if (e && dock) scrollBy(0, Math.max(e === line ? 0 : -1e5, e.getBoundingClientRect().bottom + 8 - dock.getBoundingClientRect().top));
};
const measure = () => {
  const to = size(), turned = to.w !== room.value.w; turning ||= turned;
  if (turned || !typing()) room.value = to;
  // Safari lays the keyboard over the page. Pinching also changes the visual viewport, but only the keyboard leaves its scale at 1.
  if (vv.scale < 1.01) root.style.setProperty('--keyboard', `${Math.max(0, innerHeight - vv.height - vv.offsetTop)}px`);
  // The bar reports its new height after this frame's callbacks, so the turn ends only behind it.
  requestAnimationFrame(() => { settle(); setTimeout(() => { turning = false; }); });
};
history.scrollRestoration = 'manual';
addEventListener('scroll', remember, { passive: true }); addEventListener('resize', measure); vv.addEventListener('resize', measure); vv.addEventListener('scroll', measure); addEventListener('focusout', () => setTimeout(measure, 300));

/** Every version whole, as large as w by h allows. */
export function fit(it: Item, w: number, h: number): Part {
  const [W, H] = sizeOf(it);
  return { part: [0, 0, W, H], width: Math.floor(W * Math.min(w / W, h / H, 1.5)) };
}

/** The line of the page names, the view button and the one for feedback. */
export const names = () => items.length > 1 || wanted || !phone() && pictured(items[0]!) ? 44 : 0;
export const BAR = 53, NOTE = 52, KEYS = 44;
/** How high the buttons of these versions stand: 56 px each, 78 with an icon, in as many lines as the width asks for. */
export const rows = (it: Item, ns: number[], w: number) => KEYS * Math.ceil(ns.length / Math.floor((w + 6) / (ns.some(n => it.cells[n]!.icon) ? 78 : 56)));
