import { icons } from './assets.generated';
import { edge, type Chapter, type Link } from './contract';

type Tile = { x: number; y: number; width: number; height: number };
type Page = { title: string; links?: Link[]; chapters: Pick<Chapter, 'at' | 'until' | 'chapter' | 'links'>[]; width: number; height: number; tileAt: (seconds: number) => Tile };

const THUMBNAIL_WIDTH = 100;

// noreferrer keeps the review's own address, which can be private, from the linked site.
const anchors = (links: Link[] = []) => links.length
  ? `<nav class="links">${links.map(({ icon, label, url }) => `<a href="${Bun.escapeHTML(url)}" target="_blank" rel="noreferrer">${icon ? `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[icon]}</svg>` : ''}${Bun.escapeHTML(label)}</a>`).join('')}</nav>` : '';

const clock = (seconds: number) => {
  const [hours, minutes, rest] = [seconds / 3600, seconds / 60 % 60, seconds % 60].map(Math.floor) as [number, number, number];
  return `${hours ? `${hours}:${String(minutes).padStart(2, '0')}` : minutes}:${String(rest).padStart(2, '0')}`;
};

export function renderPage(template: string, { title, links, chapters, width, height, tileAt }: Page) {
  const divisor = (a: number, b: number): number => b ? divisor(b, a % b) : a;
  // A chapter's picture is its last thumbnail, which shows its result.
  const rows = chapters.map(({ at, until, chapter, links }) => {
    const tile = tileAt(until), start = edge(at);
    return `<li><a href="#t=${start}"><i style="width:${tile.width}px;height:${tile.height}px;background-position:-${tile.x}px -${tile.y}px;zoom:${THUMBNAIL_WIDTH / tile.width}"></i>`
      + `<span><b>${Bun.escapeHTML(chapter)}</b><small>${clock(start)}</small></span></a>${anchors(links)}</li>`;
  });
  const values: Record<string, string> = {
    TITLE: Bun.escapeHTML(title), ASPECT: `${width / divisor(width, height)}/${height / divisor(width, height)}`,
    LINKS: anchors(links), CHAPTER: Bun.escapeHTML(chapters[0]!.chapter), CHAPTERS: rows.join(''),
  };
  return template.replace(/\{\{([A-Z]+)\}\}/g, (_, key: string) => values[key]!);
}

// A step's note as the page drawn beside its footage. Raw HTML shows as text, so a logged <Tag> stays visible.
// Options: https://bun.com/docs/runtime/markdown
export const notePage = (chapter: string, markdown: string, background: string) => `<!doctype html><meta charset="utf-8"><style>
body{margin:0;padding:24px;font:24px/1.45 system-ui,sans-serif;color:#20302a;background:${background}}
article{padding:20px 22px;border:2px solid #e1e5e0;border-radius:16px;background:#fff}
h2{margin:0 0 16px;font-size:20px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#5c6a60}
p,ul,ol,pre,table{margin:0 0 18px}article>:last-child{margin-bottom:0}ul,ol{padding-left:30px}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{padding:8px 12px 8px 0;border-bottom:2px solid #e9ece8;text-align:left;vertical-align:top}th{font-weight:600}
code{font:20px/1.45 ui-monospace,monospace;overflow-wrap:anywhere}pre{padding:10px 12px;border-radius:10px;background:#f3f5f2;white-space:pre-wrap}
</style><article><h2>${Bun.escapeHTML(chapter)}</h2>${Bun.markdown.html(markdown, { noHtmlBlocks: true, noHtmlSpans: true, autolinks: true })}</article>`;
