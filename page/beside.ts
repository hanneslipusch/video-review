import { root, still } from './layout';

const GAP = 14, EDGE = 8;
type Spot = [x: number, y: number];
/** Where the note stands, seen from the first point of the drawing, so it keeps its place while the page scrolls or the drawing grows. */
let from: Spot | null = null;
/** 129 points of a line, on the screen. */
const points = (line: SVGPathElement) => {
  const long = line.getTotalLength(), to = line.getScreenCTM()!;
  return Array.from({ length: 129 }, (_, k) => line.getPointAtLength(long * k / 128).matrixTransform(to));
};

/** Puts the open note beside the drawing: never on a line, always in the window. It stays where it is as long as both hold. */
export function beside() {
  const e = document.querySelector<HTMLElement>('.beside'); if (!e) { from = null; return; }
  const on = document.querySelector('.large') ?? document, lines = (sel: string) => [...on.querySelectorAll<SVGPathElement>(sel)].flatMap(points);
  const mine = lines(`[data-on="${e.dataset.on}"] .grip`), all = lines('.grip');
  if (!mine.length) return;
  const w = e.offsetWidth, h = e.offsetHeight, maxX = root.clientWidth - w - EDGE, maxY = document.querySelector('.dock')!.getBoundingClientRect().top - h - EDGE;
  const inX = (x: number) => Math.max(EDGE, Math.min(maxX, x)), inY = (y: number) => Math.max(EDGE, Math.min(maxY, y));
  const xs = mine.map(p => p.x), ys = mine.map(p => p.y), l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys);
  /** How many points of a line the note would cover there, and how far it would stand from the drawing. */
  const hits = ([x, y]: Spot) => all.filter(p => p.x > x - EDGE && p.x < x + w + EDGE && p.y > y - EDGE && p.y < y + h + EDGE).length;
  const far = ([x, y]: Spot) => Math.hypot(Math.max(0, x - r, l - x - w), Math.max(0, y - b, t - y - h));
  const stays: Spot | null = from && [inX(mine[0]!.x + from[0]), inY(mine[0]!.y + from[1])], kept = stays && !hits(stays) && far(stays) < 3 * GAP;
  const around: Spot[] = [[r + GAP, inY(t)], [l - GAP - w, inY(t)], [inX(l), b + GAP], [inX(l), t - GAP - h]];
  let to = kept ? stays : around.find(([x, y]) => x === inX(x) && y === inY(y) && !hits([x, y]));
  // A drawing over most of the page: the free place nearest to its middle, else the one that covers least.
  if (!to) {
    const grid = Array.from({ length: 24 * 24 }, (_, k): Spot => [EDGE + (maxX - EDGE) * (k % 24) / 23, EDGE + (maxY - EDGE) * Math.floor(k / 24) / 23]);
    const off = ([x, y]: Spot) => Math.hypot(x + w / 2 - (l + r) / 2, y + h / 2 - (t + b) / 2);
    to = grid.map(p => [hits(p), off(p), p] as const).sort((p, q) => p[0] - q[0] || p[1] - q[1])[0]![2];
  }
  const was = e.style.translate, [x, y] = to.map(Math.round) as Spot; e.style.translate = `${x}px ${y}px`;
  if (!still() && !kept) e.animate(from ? { translate: [was, e.style.translate] } : { opacity: [0, 1], scale: [.94, 1], transformOrigin: Array(2).fill(`${(l + r) / 2 - x}px ${(t + b) / 2 - y}px`) }, { duration: 140, easing: 'cubic-bezier(.23, 1, .32, 1)' });
  from = [x - mine[0]!.x, y - mine[0]!.y];
}
addEventListener('scroll', beside, { passive: true, capture: true }); addEventListener('resize', beside);
