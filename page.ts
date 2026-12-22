import { edge, type Chapter, type Link } from './contract';

type Tile = { x: number; y: number; width: number; height: number };
type Page = { title: string; links?: Link[]; chapters: Pick<Chapter, 'at' | 'until' | 'chapter' | 'links'>[]; width: number; height: number; tileAt: (seconds: number) => Tile };

const THUMBNAIL_WIDTH = 100;

// noreferrer keeps the review's own address, which can be private, from the linked site.
const anchors = (links: Link[] = []) => links.length
  ? `<nav class="links">${links.map(({ label, url }) => `<a href="${Bun.escapeHTML(url)}" target="_blank" rel="noreferrer">${Bun.escapeHTML(label)}</a>`).join('')}</nav>` : '';

export function renderPage(template: string, { title, links, chapters, width, height, tileAt }: Page) {
  const divisor = (a: number, b: number): number => b ? divisor(b, a % b) : a;
  // A chapter's picture is its last thumbnail, which shows its result.
  const rows = chapters.map(({ at, until, chapter, links }) => {
    const tile = tileAt(until), time = `${Math.floor(at / 60)}:${String(Math.floor(at % 60)).padStart(2, '0')}`;
    return `<li><a href="#t=${edge(at)}"><i style="width:${tile.width}px;height:${tile.height}px;background-position:-${tile.x}px -${tile.y}px;zoom:${THUMBNAIL_WIDTH / tile.width}"></i>`
      + `<span><b>${Bun.escapeHTML(chapter)}</b><small>${time}</small></span></a>${anchors(links)}</li>`;
  });
  const values: Record<string, string> = {
    TITLE: Bun.escapeHTML(title), ASPECT: `${width / divisor(width, height)}/${height / divisor(width, height)}`,
    LINKS: anchors(links), CHAPTER: Bun.escapeHTML(chapters[0]!.chapter), CHAPTERS: rows.join(''),
  };
  return template.replace(/\{\{([A-Z]+)\}\}/g, (_, key: string) => values[key]!);
}
