import { createElement } from 'preact';
import { useSignal } from '@preact/signals';
import type { TargetedPointerEvent } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { items, sizeOf } from './data';
import { beside } from './beside';
import { BAR, KEYS, phone, room } from './layout';
import { drawing, hold, Picture } from './picture';
import { first, held as before, large, shrink, step } from './store';
import type { Point } from './types';
import { titleOf } from './words';

/** The middle of the view as shares of the picture, and how many screen pixels one picture pixel gets. */
type Camera = { x: number; y: number; scale: number };

/** One picture up to its real size, on a phone up to twice that: a click opens it there, a tap or Enter shows all of it first. Wheel and pinch go closer at the pointer, a drag moves, flipping versions keeps the spot. */
export function Large({ i }: { i: number }) {
  const box = useRef<HTMLDivElement>(null), it = items[i]!, { n: own, mark, spot } = large.value!, n = [before.value ? 0 : own, own].find(k => it.cells[k]?.size) ?? first(i), [W, H] = sizeOf(it);
  const { w, h } = room.value, high = h - BAR - (phone() ? KEYS : 0), most = phone() && w < high ? 2 : 1, whole = Math.min(1, w / W, high / H);
  const held = (c: Camera): Camera => {
    const scale = Math.min(most, Math.max(whole, c.scale)), half = [w / 2 / W / scale, high / 2 / H / scale], keep = (v: number, by: number) => by >= .5 ? .5 : Math.min(1 - by, Math.max(by, v));
    return { scale, x: keep(c.x, half[0]!), y: keep(c.y, half[1]!) };
  };
  const camera = useSignal<Camera>(spot ? { x: spot[0], y: spot[1], scale: 1 } : { x: .5, y: .5, scale: 0 }), c = held(camera.value), fingers = useRef(new Map<number, Point>()), travel = useRef(0), began = useRef(0);

  /** Closer by `by` at one point of the screen, and moved. */
  const zoom = (px: number, py: number, by: number, dx = 0, dy = 0) => {
    const now = held(camera.value), { scale } = held({ ...now, scale: now.scale * by });
    camera.value = held({ scale, x: now.x - dx / now.scale / W + (px - w / 2) / W * (1 / now.scale - 1 / scale), y: now.y - dy / now.scale / H + (py - high / 2) / H * (1 / now.scale - 1 / scale) });
  };
  const hands = {
    onWheel(e: WheelEvent) { e.preventDefault(); zoom(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0015))); },
    onPointerDown(e: TargetedPointerEvent<HTMLElement>) {
      if (e.button) return;
      if (!fingers.current.size) { travel.current = 0; began.current = e.clientX; }
      fingers.current.set(e.pointerId, [e.clientX, e.clientY]);
      // Two fingers never flip.
      if (fingers.current.size > 1) began.current = NaN;
      if (!drawing(e)) e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove(e: TargetedPointerEvent<HTMLElement>) {
      const all = fingers.current, was = all.get(e.pointerId); if (!was) return;
      const now: Point = [e.clientX, e.clientY], other = [...all].find(([id]) => id !== e.pointerId)?.[1];
      all.set(e.pointerId, now); travel.current += Math.abs(now[0] - was[0]) + Math.abs(now[1] - was[1]); if (travel.current > 8) hold.not();
      if (other) { const far = (p: Point) => Math.hypot(p[0] - other[0], p[1] - other[1]); zoom((now[0] + other[0]) / 2, (now[1] + other[1]) / 2, far(now) / Math.max(1, far(was)), (now[0] - was[0]) / 2, (now[1] - was[1]) / 2); }
      else if (!drawing(e)) zoom(0, 0, 1, now[0] - was[0], now[1] - was[1]);
    },
    onPointerUp(e: TargetedPointerEvent<HTMLElement>) {
      const dx = e.clientX - began.current, { scale } = held(camera.value); hold.end();
      if (!fingers.current.delete(e.pointerId)) return;
      if (fingers.current.size || drawing(e) || hold.took() || hold.twice) return;
      // A tap goes to the real size and back, a click there back to the page.
      if (travel.current < 8) { if (scale < .99) zoom(e.clientX, e.clientY, 1 / scale); else if (e.pointerType === 'mouse') shrink(); else zoom(0, 0, 0); }
      else if (W * scale <= w + 1 && e.pointerType !== 'mouse' && Math.abs(dx) > 40) step(i, dx < 0 ? 1 : -1);
    },
    onPointerCancel(e: TargetedPointerEvent<HTMLElement>) { fingers.current.delete(e.pointerId); hold.end(); },
    // Without this Chrome keeps a swipe rolling and swallows the next tap.
    onTouchMove(e: TouchEvent) { e.preventDefault(); },
  };
  useLayoutEffect(() => { box.current!.focus(); }, []);
  useLayoutEffect(() => queueMicrotask(beside));
  return (
    <div ref={box} class="large" role="dialog" tabIndex={-1} aria-label={titleOf(it)} style={{ height: `${high}px` }} {...hands}>
      <Picture i={i} n={n} mark={mark} view={{ part: [c.x * W - w / 2 / c.scale, c.y * H - high / 2 / c.scale, w / c.scale, high / c.scale], width: w }} />
    </div>
  );
}
