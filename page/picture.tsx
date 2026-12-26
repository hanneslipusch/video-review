import { createElement, Fragment } from 'preact';
import { useSignal, type Signal } from '@preact/signals';
import type { TargetedPointerEvent } from 'preact';
import { useRef } from 'preact/hooks';
import { items, sizeOf, versions } from './data';
import { phone, root, toField, type Part } from './layout';
import { Live } from './live';
import { laid } from './shot';
import { enlarge, erase, held, inked, large, notes, old, pencil, record, step } from './store';
import type { Mark, Point } from './types';
import { nameOf, say, titleOf } from './words';

/** Curves through the midpoints, so a quick hand still draws a smooth line. */
const curve = (a: Point, b: Point) => `Q${a} ${(a[0] + b[0]) / 2} ${(a[1] + b[1]) / 2}`;
const path = (p: Point[]): string => `M${p[0]}${p.slice(1).map((q, i) => curve(p[i]!, q)).join('')}L${p.at(-1)}`;
/** Given a signal, the line follows the pen by itself: no component runs while the hand moves. */
const Line = ({ d }: { d: string | Signal<string> }) => <><path class="halo" d={d} /><path class="ink" d={d} /></>;
/** The pencil draws, and so does Shift without it. */
export const drawing = (e: PointerEvent) => pencil.value || e.shiftKey;
/** An arrow to the right, unless given another drawing or a turn. */
export const Icon = ({ d = 'M6 12h12M13 7l5 5-5 5', turn = 0 }: { d?: string; turn?: number }) => <svg class="icon" viewBox="0 0 24 24" style={{ rotate: `${turn}deg` }}><path d={d} /></svg>;

/** What the agent chose for an item or a version: its shapes come from Lucide. */
export const Shape = ({ of }: { of: string | undefined }) => of ? <svg class="icon" viewBox="0 0 24 24" dangerouslySetInnerHTML={{ __html: of }} /> : null;

/** The pictures of this item and the next, fetched and decoded, so no key waits for one. */
const loaded: Record<string, HTMLImageElement> = {};
export const load = (i: number) => { for (const c of items[i]?.cells ?? []) if (c.image) { const e = loaded[c.image] ??= Object.assign(new Image(), { src: c.image }); void e.decode().catch(() => {}); } };

/** A press that lasts does something else than a tap. */
let timer = 0, lasted = false;
export const hold = {
  /** The old version shows in the same place until you let go. */
  old() { lasted = false; hold.not(); timer = window.setTimeout(() => { lasted = held.value = true; }, 160); },
  /** The hand moves on, so it was no hold. */
  not() { clearTimeout(timer); },
  end() { hold.not(); if (lasted) held.value = false; },
  /** Whether this tap only ended a hold. */
  took: () => lasted,
  /** The second click of a double one: the first has done it already. */
  twice: false,
};
addEventListener('mousedown', e => { hold.twice = e.detail > 1; }, true);
/** A finger that rests holds the old version; the menu of a mouse stays the browser's. */
addEventListener('contextmenu', e => { if ((e as PointerEvent).pointerType === 'touch' && (e.target as Element).closest('.picture, .text')) e.preventDefault(); });

/** The pieces of a line inside a picture of W by H. The point after leaving it lies on the edge. */
const clip = (line: Point[], W: number, H: number) => {
  const pieces: Point[][] = [[]], all = line.map(([x, y]): Point => [Math.min(W, Math.max(0, x)), Math.min(H, Math.max(0, y))]), inside = (k: number) => !!all[k] && String(line[k]) === String(all[k]);
  all.forEach((p, k) => { if ([k - 1, k, k + 1].some(inside)) pieces.at(-1)!.push(p); else pieces.push([]); });
  return pieces.filter(piece => piece.length > 1);
};
/** A pen set down beside a picture draws on the nearest one. */
addEventListener('pointerdown', e => {
  hold.twice = false;
  if (!drawing(e) || (e.target as Element).closest('button, .dock, .ask')) return;
  const far = (p: Element) => { const r = p.getBoundingClientRect(); return Math.hypot(r.x + r.width / 2 - e.clientX, r.y + r.height / 2 - e.clientY); };
  const [near] = [...document.querySelectorAll('.page [data-picture]')].sort((a, b) => far(a) - far(b));
  if (!large.value) near?.dispatchEvent(new PointerEvent('pointerdown', e));
});

/** One version of a picture, or a part of it. Lines live in its own pixels, so they stay on their spot at any size. */
export function Picture({ i, n, view: { part, width }, still = false, mark }: { i: number; n: number; view: Part; still?: boolean; mark?: Mark | null | undefined }) {
  const item = items[i]!, cell = item.cells[n]!, [W, H] = cell.size!, [x, y, w, h] = part, pen = useRef<Point[]>([]), from = useRef<Point | null>(null), far = useRef(false), touched = useRef<string | undefined>(undefined), live = useSignal('');
  const at = (e: TargetedPointerEvent<HTMLElement>): Point => { const r = e.currentTarget.getBoundingClientRect(); return [Math.round(x + (e.clientX - r.left) / r.width * w), Math.round(y + (e.clientY - r.top) / r.height * h)]; };
  const strokes = still ? [] : inked(i).filter(s => s.n === n), stop = () => { delete root.dataset.pen; live.value = ''; from.current = null; hold.end(); };
  const hands = still ? {} : {
    'data-picture': true, 'data-on': n, 'data-cap': large.value || n !== old(i) ? undefined : say.space, onPointerCancel: stop,
    // Enter presses it without a pointer.
    onClick: (e: MouseEvent) => { if (!e.detail && !large.value) enlarge(n); },
    onPointerDown(e: TargetedPointerEvent<HTMLElement>) {
      // A second finger means pinching, not drawing.
      if (!e.isPrimary) return stop();
      if (e.button) return;
      from.current = [e.clientX, e.clientY]; far.current = false; touched.current = (e.target as SVGElement).dataset.line;
      if (!drawing(e)) return hold.old();
      e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); pen.current = [at(e)]; live.value = path(pen.current); root.dataset.pen = '';
    },
    onPointerMove(e: TargetedPointerEvent<HTMLElement>) {
      if (!from.current || !e.isPrimary) return;
      // A circle ends where it began, so what counts is how far the hand ever got.
      if (Math.hypot(e.clientX - from.current[0], e.clientY - from.current[1]) > 8 && !far.current) { far.current = true; hold.not(); }
      if (live.value) { const to = at(e); live.value += curve(pen.current.at(-1)!, to); pen.current.push(to); }
    },
    onPointerUp(e: TargetedPointerEvent<HTMLElement>) {
      const dx = e.clientX - (from.current?.[0] ?? e.clientX), tapped = !!from.current && !far.current, looked = hold.took(), drew = !!live.value;
      stop();
      // A tap on a line of yours takes it away.
      if (tapped && touched.current) return erase(i, strokes[+touched.current]);
      if (drew && !tapped) {
        const lines = clip(pen.current, W, H);
        if (lines.length) { record(i, { n, size: [W, H], lines }); toField(); }
        return;
      }
      if (drawing(e) || large.value || looked) return;
      if (!tapped) { if (Math.abs(dx) > 40 && e.pointerType !== 'mouse') step(i, dx < 0 ? 1 : -1); return; }
      if (hold.twice) return;
      const [X, Y] = at(e), [wide, high] = sizeOf(item);
      enlarge(n, undefined, phone() ? undefined : [X / wide, Y / high]);
    },
  };
  const share = (a: number, from: number, all: number) => `${(a - from) / all * 100}%`;
  // On the page it is a button; inside another button or the large view it is not.
  const Tag = still || large.value ? 'div' : 'button';
  return (
    <Tag class="picture" aria-label={`${titleOf(item)}, ${nameOf(n)}`} style={{ width: `${width}px`, aspectRatio: `${w} / ${h}` }} {...hands} onPointerLeave={e => { if (e.pointerType === 'mouse' && !large.value) hold.end(); }}>
      {/* Every version stays in the page, so none is ever fetched or decoded in the moment it shows. */}
      {item.cells.map((c, k) => c.size && (k === n || !still) && (c.html ? <Live key={k} of={`${item.name}/${k}`} cell={c} off={k !== n} x={x} y={y} scale={width / w} /> : <img key={k} class={k === n ? '' : 'off'} src={c.image!} alt="" decoding="sync"
        style={{ width: share(c.size[0], 0, w), height: share(c.size[1], 0, h), left: share(0, x, w), top: share(0, y, h) }} />))}
      <svg viewBox={part.join(' ')} aria-hidden="true">
        {/* A sent line stays until the agent has answered. */}
        {!still && <g class="sent">{notes[i]!.value.filter(m => !m.reply && m !== mark && m.version === versions[n]).flatMap(m => laid(m.strokes, m.size, cell)).map(line => <Line d={path(line)} />)}</g>}
        {mark && laid(mark.strokes, mark.size, cell).map(line => <Line d={path(line)} />)}
        {strokes.map((s, k) => { const d = laid(s.lines, s.size, cell).map(path).join(''); return d && <><Line d={d} /><path class="grip" data-line={k} d={d} /></>; })}
        {!still && <Line d={live} />}
      </svg>
    </Tag>
  );
}
