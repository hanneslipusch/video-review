import { items, stood, versions } from './data';
import type { Cell, Item, Mark, Pictures, Point, Size } from './types';

/** A picture of another width shows all of it larger or smaller; one that only grew or shrank at its end leaves every place where it was. */
export const scaled = (lines: Point[][], by: number) => lines.map(line => line.map(([x, y]): Point => [Math.round(x * by), Math.round(y * by)]));
/** The file at the place that a mark names. */
export const cellOf = ({ item, version }: Mark) => items.find(({ name }) => name === item)?.cells[versions.indexOf(version)];
const inside = (lines: Point[][], H: number) => lines.filter(line => line.some(([, y]) => y <= H));
/** Where lines recorded on a size lie on the version as it is now. A page the agent wrote flows anew in another size, so there they lie nowhere until the old size returns. */
export const laid = (lines: Point[][], from: Size | undefined, cell: Cell | undefined): Point[][] => !from || !cell?.size || cell.html && `${cell.size}` !== `${from}` ? [] : inside(scaled(lines, cell.size[0] / from[0]), cell.size[1]);

/** Lines of a mark lie outside its version as it is now, so the person does not see them there. */
export const hidden = (m: Mark) => laid(m.strokes, m.size, cellOf(m)).length < m.strokes.length;

/** The part of a picture around the lines on it: 12 % of its width on each side, clipped at its edge. The page shows it and the agent gets it. */
export function around(strokes: Point[][], [W, H]: Size): [x: number, y: number, w: number, h: number] {
  const all = strokes.flat(), xs = all.map(p => p[0]), ys = all.map(p => p[1]), room = W * .12, x = Math.max(0, Math.min(...xs) - room), y = Math.max(0, Math.min(...ys) - room);
  return [x, y, Math.min(W, Math.max(...xs) + room) - x, Math.min(H, Math.max(...ys) + room) - y];
}

/** A canvas too large for the browser gives an empty image, without an error. */
const url = (canvas: HTMLCanvasElement) => { const data = canvas.toDataURL('image/jpeg', .92); if (data === 'data:,') throw new Error('too large'); return data; };
/** What goes to the agent with a mark: the whole version and the part around the lines, both with the lines in it. Drawn here, because only this browser has what the person saw. Where it cannot, the mark goes without. */
export async function pictures(mark: Mark): Promise<Pictures> {
  const { item, version, text, strokes, size, theme } = mark, cell = cellOf(mark), [W, H] = size ?? [], lines = inside(strokes, H ?? 0);
  if (!cell || !W || !H || (!text && !strokes.length)) return {};
  try {
    const image = await (cell.html ? photo(standing(item, versions.indexOf(version), cell.html), W, H, theme) : loaded(cell.image!)), scale = cell.html ? 2 : 1;
    const whole = Object.assign(document.createElement('canvas'), { width: W * scale, height: H * scale }), pen = whole.getContext('2d')!;
    pen.fillStyle = getComputedStyle(document.documentElement).backgroundColor; pen.fillRect(0, 0, whole.width, whole.height);
    pen.scale(scale, scale); pen.drawImage(image, 0, 0, W, H);
    pen.lineCap = pen.lineJoin = 'round';
    const thick = Math.max(3, W / 300);
    for (const [color, width] of [['#fff', thick * 2], ['#d92d20', thick]] as const) for (const line of lines) {
      pen.strokeStyle = color; pen.lineWidth = width; pen.beginPath(); for (const [x, y] of line) pen.lineTo(x, y); pen.stroke();
    }
    if (!lines.length) return { picture: url(whole) };
    const [x, y, w, h] = around(lines, [W, H]).map(v => v * scale) as [number, number, number, number], part = Object.assign(document.createElement('canvas'), { width: w, height: h });
    part.getContext('2d')!.drawImage(whole, x, y, w, h, 0, 0, part.width, part.height);
    return { picture: url(whole), cutout: url(part) };
  } catch { return {}; }
}

async function loaded(src: string) { const image = Object.assign(new Image(), { src }); await image.decode(); return image; }

/** The page in a frame as it stands. */
const asked = (frame: HTMLIFrameElement) => new Promise<string>((done, fail) => {
  const { port1, port2 } = new MessageChannel(); AbortSignal.timeout(5000).onabort = fail;
  port1.onmessage = ({ data }) => done(data); frame.contentWindow!.postMessage('shot', '*', [port2]);
});
async function apart(html: string, W: number, H: number) {
  const frame = Object.assign(document.createElement('iframe'), { srcdoc: html, style: `position:fixed;visibility:hidden;border:0;width:${W}px;height:${H}px` });
  frame.setAttribute('sandbox', 'allow-scripts'); document.body.append(frame);
  await new Promise(done => { frame.onload = done; });
  return asked(frame).finally(() => frame.remove());
}
const standing = (item: string, n: number, html: string) => stood.get(`${item}/${n}`) ?? html;
/** Pages as they stood when the person last began to write or drew on them. */
const shots = new Map<string, Promise<string | undefined>>();
function shoot(html: string) {
  // The large view lies over the page and may hold the same version.
  const frame = [...document.querySelectorAll<HTMLIFrameElement>('main iframe')].findLast(({ srcdoc }) => srcdoc === html); if (!frame) return;
  // The person may turn to another item before it answers, and a frame that left the page never does.
  const left = new Promise<undefined>(done => new MutationObserver((_, watch) => { if (!frame.isConnected) { watch.disconnect(); done(undefined); } }).observe(document, { childList: true, subtree: true }));
  shots.set(html, Promise.race([asked(frame), left]).catch(() => undefined));
}
/** Keeps how a version stands, since what the person did in it is gone once they turn to another item. */
export const capture = ({ name, cells }: Item, n: number) => { const html = cells[n]?.html; if (html) shoot(standing(name, n, html)); };
/** A version the agent wrote lives in a closed frame, which hands over its page as it stands (shell.html). An SVG draws that without running or loading anything. */
async function photo(html: string, W: number, H: number, theme = 'light') {
  if (!shots.has(html)) shoot(html);
  const page = await shots.get(html) ?? await apart(html, W, H);
  const image = await loaded(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject width="${W}" height="${H}">${page}</foreignObject><style>:root{color-scheme:${theme} !important}</style></svg>`)}`);
  // Safari calls an SVG loaded before the font inside it is, and draws it without its words: https://bugs.webkit.org/show_bug.cgi?id=219770
  await new Promise(done => setTimeout(done, 300));
  return image;
}
