import { createElement } from 'preact';
import { signal } from '@preact/signals';
import { items, kinds, pictured, wanted } from './data';
import { along, ask, did } from './feedback';
import { field, root, toField } from './layout';
import { act, at, go, held, opened, pencil, press, shrink, step, undo, writing } from './store';
import { swap } from './view';

/** The version a key stands for: its number, printed on the key or where a digit needs Shift; the old one by O, and by X under the left hand. */
const byKey = (i: number, key: string, code: string) => { const n = 'XO'.includes(key) ? 0 : +(/^[1-9]$/.exec(key) ?? /^Digit([1-9])$/.exec(code)?.[1] ?? NaN); return kinds(items[i]!).find(k => k === n); };
/** Everything lies under the left hand, by the letter printed on the key; N is a second way to T. */
const LETTERS: Record<string, (i: number, back: boolean) => void> = {
  Q: i => go(i - 1),
  W: i => go(i + 1),
  D: i => { if (pictured(items[i]!)) pencil.value = !pencil.value; },
  F: swap,
  T: toField,
  N: toField,
  Z: undo,
  // Whoever just left the field may still be typing: a letter in a word sends nothing, one alone waits for the next.
  S: () => { if (!stray()) act(); else if (alone) late = window.setTimeout(act, WAIT); },
  ...wanted && { G: ask },
};
/** What a control needs: its key, a version by its number, and in one to three words what it does. Without words it has no tooltip. */
export const keyed = (key: string | number, tip?: string | false) => ({ 'aria-keyshortcuts': typeof key === 'number' ? key ? `${key}` : 'O' : key, 'data-tip': tip || undefined });

const Cap = ({ k }: { k: string }) => <kbd>{k === 'Escape' ? 'Esc' : k}</kbd>;

/* One tooltip for the whole page. The first waits, a neighbour of an open one comes at once and without motion, and so does one you reach by Tab. */
const WAIT = 400, tip = signal<{ of: Element; still: boolean } | null>(null), caps = signal(false);
let over: Element | null = null, timer = 0, closed = -WAIT, tabbed = false;
const close = () => { clearTimeout(timer); if (tip.value) closed = performance.now(); tip.value = null; };
const point = (to: Element | null, byTab = false) => {
  if (to === over) return;
  close(); over = to;
  // What the field says is enough while you write in it.
  if (!to || to === document.activeElement && to === field()) return;
  const still = byTab || performance.now() - closed < WAIT, open = () => { tip.value = { of: to, still }; };
  if (still) open(); else timer = window.setTimeout(open, WAIT);
};
const tipped = (e: Event) => (e.target as Element).closest('[data-tip]');
/** The hand is on the tooltip, or on its way there from the control. Presses go through to what lies under it. */
const onTip = ({ clientX: x, clientY: y }: PointerEvent) => {
  const a = document.querySelector('.tip')!.getBoundingClientRect(), b = face(tip.value!.of).getBoundingClientRect(), between = (v: number, p: number, q: number) => v >= Math.min(p, q) && v <= Math.max(p, q);
  return between(x, a.left, a.right) && between(y, a.top, a.bottom) || between(x, Math.max(a.left, b.left), Math.min(a.right, b.right)) && between(y, Math.max(a.top, b.top), Math.min(a.bottom, b.bottom));
};
for (const kind of ['pointerover', 'pointermove'] as const) addEventListener(kind, e => {
  const to = e.pointerType === 'mouse' && !e.buttons ? tipped(e) : null;
  if (armed && !caps.value && kind === 'pointermove') arm();
  // One reached by Tab stays until the focus goes.
  if (!(tip.value && (onTip(e) || !to && tabbed && over === document.activeElement))) point(to);
});
root.addEventListener('pointerleave', () => point(null));
addEventListener('scroll', close, { passive: true, capture: true });

/* Focus is never lost: where a page, a view or the large picture takes a control away, its like gets it. */
let last: Element | null = null;
addEventListener('focusin', e => { const on = e.target as Element; if (!on.matches('.large')) last = on.matches('button') ? on : null; if (tabbed) point(tipped(e), true); });
/** What a control is called: its first word in the page's own data. */
const named = (e: Element) => [...e.attributes].find(a => /^data-(?!tip)/.test(a.name));
// The hand lifts, or a key presses it: a click by hand counts its clicks. After the hand another view may already lie there.
for (const kind of ['pointerup', 'click'] as const) addEventListener(kind, e => { const on = (e.target as Element).closest?.('button, [data-para], [data-note]'), it = !e.detail && on && named(on); if (it) did(`${it.name.slice(5)} ${it.value}`.replace(' true', '')); }, true);
export const keep = () => {
  if (!last || document.activeElement !== document.body) return;
  const name = named(last);
  (last.isConnected ? last as HTMLElement : name && document.querySelector<HTMLElement>(`[${name.name}="${name.value}"]`))?.focus({ preventScroll: true });
};

const onScreen = (sel: string) => [...document.querySelectorAll(sel)].filter(e => e.checkVisibility({ visibilityProperty: true }) && !e.closest('[inert]'));
/** Where the lines of its words are, or where it is itself. */
const lines = (e: Element) => { const words = document.createRange(); words.selectNodeContents(e); return e.textContent && e !== field() ? [...words.getClientRects()] : [e.getBoundingClientRect()]; };
/** What you see of a control: its key or sign, or its words. */
const face = (e: Element) => e.querySelector('.key') ?? e.querySelector('.icon, span') ?? e;
/** Puts it in the nearest free place beside a control, or beside its ring: never on words, on another key or in the field. */
function place(e: HTMLElement | null, of: Element) {
  if (!e) return;
  const w = e.offsetWidth, h = e.offsetHeight, own = (of.matches(':focus-visible') ? of : face(of)).getBoundingClientRect(), x = own.x + Math.min(own.width, 96) / 2 - w / 2, y = own.y + own.height / 2 - h / 2;
  // What the bar covers is not read.
  const dock = document.querySelector('.dock')!, edge = dock.getBoundingClientRect().top, taken = [own, ...onScreen('p, .names span, .names b, .key, textarea').flatMap(k => lines(k).filter(r => dock.contains(k) || r.top < edge))];
  for (let far = 4; far < 76; far += 6) for (const [left, top] of [[own.left - w - far, y], [x, own.bottom + far], [x, own.top - h - far], [own.right + far, y]] as const) {
    const at = Math.max(8, Math.min(innerWidth - w - 8, left));
    if (top >= 4 && top + h <= innerHeight - 4 && !taken.some(r => at < r.right + 2 && at + w > r.left - 2 && top < r.bottom + 2 && top + h > r.top - 2)) { e.style.translate = `${Math.round(at)}px ${Math.round(top)}px`; return; }
  }
  e.style.opacity = '0';
}
/** What lies over the page: the tooltip, or all keys at once. Screen readers get both from the controls themselves. */
export function Hints() {
  const now = tip.value, k = now?.of.getAttribute('aria-keyshortcuts');
  if (caps.value) return <div aria-hidden="true">{onScreen('[aria-keyshortcuts], [data-cap]').map(e => {
    // On a sign or a key with one character, after a name, in the corner of a picture or the field.
    const it = face(e), sign = it.matches('.icon') || it.matches('.key') && it.textContent!.length < 2, r = lines(it)[0]!;
    return <div class="tip cap" style={{ translate: `${sign ? r.x + r.width / 2 : it === e ? r.x + 30 : r.right + 13}px ${it === e ? Math.max(13, r.y + 6) : r.y + r.height / 2}px` }}><Cap k={e.getAttribute('aria-keyshortcuts') ?? e.getAttribute('data-cap')!} /></div>;
  })}</div>;
  return now && <div key={now.of} ref={e => place(e, now.of)} class="tip" data-still={now.still} aria-hidden="true">{now.of.getAttribute('data-tip')}{k && <Cap k={k} />}</div>;
}

// A click takes no focus, so no key ever presses the last button again and the words you write stay in reach.
// Neither does the pen, so the note stays beside the drawing for the next stroke.
addEventListener('mousedown', e => { const on = e.target as Element; if (on.closest('button') || (pencil.value || e.shiftKey) && !on.closest('.note, .ask')) e.preventDefault(); });
addEventListener('pointerdown', () => { armed = tabbed = false; last = null; clearTimeout(late); close(); delete root.dataset.keys; }, true);

/* Shift held shows every key, unless the hand moves on to draw with it. */
let armed = false, late = 0;
const arm = () => { armed = true; clearTimeout(late); late = window.setTimeout(() => { caps.value = armed; }, WAIT); };
/* When a letter came that was not meant for the page: on leaving the field, in the word that goes on after it, from a key held down. */
let rough = -WAIT, alone = true;
const stray = () => performance.now() - rough < WAIT;
addEventListener('focusout', e => { if (e.target === field()) { rough = performance.now(); alone = true; } });

const release = () => { if (armed) clearTimeout(late); held.value = caps.value = armed = false; delete root.dataset.shift; };
addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Shift') release(); else caps.value = false; });
addEventListener('blur', () => { clearTimeout(late); release(); close(); });
const ARROWS = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'];
addEventListener('keydown', e => {
  if (e.isComposing) return;
  const { key } = e, on = e.target as HTMLElement, i = at.value, inField = on === field(), onButton = !!on.closest('button'), letter = key.toUpperCase(), turn = ARROWS.indexOf(key);
  const run = (act: () => void) => { e.preventDefault(); if (!e.repeat) { if (!stray()) did(key.trim() || 'Space'); root.dataset.keys = ''; act(); setTimeout(keep); } };
  tabbed = key === 'Tab' || tabbed && key === 'Shift';
  // The field for feedback keeps its keys.
  if (along.value) return;
  if (key === 'Shift') { root.dataset.shift = ''; if (!e.repeat && !inField) arm(); return; }
  clearTimeout(late); armed = false;
  if (e.repeat) { rough = performance.now(); alone = false; } else caps.value = false;
  if (key === 'Escape' && tip.value) return run(close);
  close();
  if (e.altKey) return;
  if (e.ctrlKey || e.metaKey) { if (letter === 'Z' && !(inField && field()!.value)) run(() => undo(i, e.shiftKey)); }
  else if (key === 'Enter') { if (!(e.shiftKey && inField) && !onButton) run(() => { act(); field()!.blur(); }); }
  else if (key === 'Escape') run(opened.value ? () => { opened.value = false; } : writing.value ? () => on.blur() : pencil.value ? () => { pencil.value = false; } : shrink);
  else if (inField) return;
  // Space holds the old version on a picture too, so there only Enter presses.
  else if (key === ' ') { if (!onButton || on.matches('.picture')) run(() => { held.value = true; }); }
  else if (turn >= 0) run(() => { const by = turn < 2 ? 1 : -1; if (turn % 2) step(i, by); else go(i + by); });
  else if (key === '?') run(() => { caps.value = true; });
  else {
    const does = LETTERS[letter], n = byKey(i, letter, e.code);
    if (n !== undefined) run(() => press(i, n)); else if (does) run(() => does(i, e.shiftKey));
    if (letter !== 'S' && stray()) { rough = performance.now(); alone = false; }
  }
});
