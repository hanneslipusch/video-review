import { realpath } from 'node:fs/promises';
import { basename, extname, join, sep } from 'node:path';
import { parse, type Node } from 'acorn';
import { diffArrays, diffWordsWithSpace } from 'diff';
import { decodeHTMLAttribute } from 'entities/decode';
import { page, symbols } from './assets.generated';
import type { Cell, Data, Item, Run, Size } from './page/types';

/** A fault in a file the agent wrote, with the file and line to look at. */
export class Fault extends Error {}
export type Picture = { bytes: Uint8Array<ArrayBuffer>; type: string };
/** What the page is given, and the pictures it may ask for by name. Nothing else in the folder can be reached. */
export type Review = { title: string; at: string; script: string; pictures: Map<string, Picture> };

const FREE: Size = [960, 540], PHONE: Size = [360, 480];
const WORDS = ['icon', 'view', 'best', 'name'], VERSION = /^(Old|[1-9])$/, FILE = /\.(png|jpe?g|svg|html|md)$/;

const lineOf = (text: string, at: number) => text.slice(0, Math.max(0, at)).split('\n').length;

/** The file's real path, which has to lie in the folder, so neither `..` nor a symlink leads out. */
async function inside(folder: string, file: string) {
  const path = await realpath(join(folder, file)).catch(() => { throw new Fault(`no file ${file}`); });
  if (!path.startsWith(folder + sep)) throw new Fault(`${file} lies outside the folder`);
  return path;
}

function icon(name: unknown) {
  const found = typeof name === 'string' && Object.hasOwn(symbols, name) ? symbols[name] : undefined;
  if (found) return found;
  const close = Object.keys(symbols).filter(symbol => symbol.split('-').some(part => String(name).toLowerCase().includes(part) && part.length > 2)).slice(0, 8);
  throw new Fault(`no icon "${name}"${close.length ? `, but there is ${close.join(', ')}` : ''}. All names: https://lucide.dev/icons`);
}

/**
 * Every loop turn and every function first asks __turn (page/shell.html), which stops what never ends: Safari and most
 * Android browsers run the frame in the page's own process. A loop stops a little before a function, so the line told is the loop's.
 */
function stoppable(code: string, line: number, sourceType: 'module' | 'script') {
  const added: [at: number, text: string][] = [];
  const walk = (node: Node) => {
    const { body } = node as Node & { body: Node & { body: (Node & { directive?: string })[] } };
    const loop = /^(For|While|Do)/.test(node.type), at = line + node.loc!.start.line - 1;
    const whole = loop || (node.type === 'ArrowFunctionExpression' && body.type !== 'BlockStatement');
    if (whole) added.push([body.start, loop ? `{__turn(${at});` : `(__turn(${at},2200),`]);
    else if (node.type.includes('Function')) added.push([body.body.findLast(statement => statement.directive)?.end ?? body.start + 1, `;__turn(${at},2200);`]);
    for (const child of Object.values(node).flat()) if (child && typeof child.type === 'string') walk(child as Node);
    if (whole) added.push([body.end, loop ? '}' : ')']);
  };
  walk(parse(code, { ecmaVersion: 'latest', sourceType, locations: true, allowReturnOutsideFunction: sourceType === 'script' }));
  let from = 0;
  return added.sort((a, b) => a[0] - b[0]).map(([at, text]) => code.slice(from, from = at) + text).join('') + code.slice(from);
}

const EMPTY = ['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'];
const LOOSE = ['html', 'head', 'body', 'p', 'li', 'dt', 'dd', 'tr', 'td', 'th', 'thead', 'tbody', 'tfoot', 'colgroup', 'option', 'optgroup'];
/** An HTML or SVG file, whole or not at all: its tags close, its scripts parse, its icons exist. */
function markup(file: string, text: string) {
  const wrong = (at: number, why: string): never => { throw new Fault(`${file}:${lineOf(text, at)}: ${why}`); };
  const script = (code: string, at: number, type: 'module' | 'script') => {
    try { return stoppable(code, lineOf(text, at), type); }
    catch (error) { const { pos, message } = error as { pos: number; message: string }; throw new Fault(`${file}:${lineOf(text, at) + lineOf(code, pos) - 1}: ${message.replace(/ \(\d+:\d+\)$/, '')}`); }
  };
  // Whole pieces at a time, so what only looks like code stays as it is: in a comment, a style, another attribute.
  const safe = text.replace(/<!--[\s\S]*?-->|(<(script|style)\b(?:"[^"]*"|'[^']*'|[^"'>])*>)([\s\S]*?)(<\/\2\s*>)|<[a-z](?:"[^"]*"|'[^']*'|[^"'>])*>/gi, (all, head: string | undefined, tag: string, code: string, end: string, at: number) => {
    if (all.startsWith('<!')) return all;
    if (!head) return all.replace(/(\son\w+\s*=\s*)("[^"]*"|'[^']*')/gi, (_, key: string, code: string, from: number) => {
      const mark = code[0]!, safe = script(decodeHTMLAttribute(code.slice(1, -1)), at + from + key.length + 1, 'script');
      return key + mark + safe.replaceAll('&', '&amp;').replaceAll(mark, `&#${mark.charCodeAt(0)};`) + mark;
    });
    const type = head.match(/\stype\s*=\s*["']?([^"'\s>]*)/i)?.[1] ?? '';
    // A script of any other type is data and never runs.
    if (tag.toLowerCase() === 'style' || (type && !/^module$|(java|ecma)script/i.test(type))) return all;
    return head + script(code, at + head.length, type.toLowerCase() === 'module' ? 'module' : 'script') + end;
  });
  const open: [tag: string, at: number][] = [], blank = (part: string) => part.replace(/[^\n]/g, ' ');
  const bare = text.replace(/<!--[\s\S]*?-->/g, blank).replace(/(<(script|style)\b[^>]*>)([\s\S]*?)(<\/\2\s*>)/gi, (_, head, __, code, end) => head + blank(code) + end);
  for (const { 1: end, 2: name, 3: rest, index } of bare.matchAll(/<(\/?)([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>/gi)) {
    const tag = name!.toLowerCase();
    if (EMPTY.includes(tag) || LOOSE.includes(tag) || rest!.endsWith('/')) continue;
    if (!end) { open.push([tag, index]); continue; }
    const last = open.pop();
    if (last?.[0] !== tag) wrong(last?.[1] ?? index, last ? `<${last[0]}> is not closed before </${tag}>` : `</${tag}> closes nothing`);
  }
  if (open.length) wrong(open.at(-1)![1], `<${open.at(-1)![0]}> is not closed`);
  return safe.replace(/<i\s+data-lucide=["']([^"']*)["']([^>]*)>\s*<\/i>/g, (all, name: string, rest: string) => {
    // With the author's own quotes, since it may stand in a string of a script.
    try { return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icon(name)}`.replaceAll('"', all.match(/["']/)![0]).replace('>', () => `${rest}>`) + '</svg>'; }
    catch (error) { return wrong(text.indexOf(all), (error as Error).message); }
  });
}

/** The size a file asks for itself: an SVG in its viewBox, HTML in its viewport. */
function sizeOf(text: string, svg: boolean): Size | undefined {
  const [w, h] = svg ? text.match(/<svg\b[^>]*\sviewBox\s*=\s*["']([^"']*)/i)?.[1]!.trim().split(/[\s,]+/).slice(2).map(Number) ?? []
    : [/\bwidth\s*=\s*(\d+)/, /\bheight\s*=\s*(\d+)/].map(side => Number(text.match(/<meta\s+name=["']viewport["']\s+content=["']([^"']*)/i)?.[1]!.match(side)?.[1]));
  return w && h ? [w, h] : undefined;
}

/** Hard-wrapped lines join; headings, list items and empty lines part. */
const paragraphs = (text: string) => text.trim().replace(/\n(?!\s*(\n|[-*•#|>]|\d+\.))\s*/g, ' ').split('\n').map(part => part.trim()).filter(Boolean);
/** What changed word by word in one phrase, as one old and one new wording, so the old one can stand alone and be read. */
function phrases(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (let from = 0, to; from < runs.length; from = to) {
    to = from + 1;
    if (runs[from]![0]) while (runs[to]?.[0] || (!runs[to]?.[1].trim() && runs[to + 1]?.[0])) to++;
    const part = runs.slice(from, to), wording = (op: -1 | 1) => part.filter(run => run[0] !== -op).map(run => run[1]).join('');
    if (wording(-1).trim() && wording(1).trim() && to - from > 1) out.push([-1, wording(-1)], [1, wording(1)]); else out.push(...part);
  }
  return out;
}
/** The paragraphs of a text, each as runs that stayed (0), went (-1) or came (1) since the old one. */
function changes(old: string, text: string): Run[][] {
  const out: Run[][] = [];
  const parts = diffArrays(paragraphs(old), paragraphs(text));
  for (const [n, { added, removed, value }] of parts.entries()) {
    if (added && parts[n - 1]?.removed) continue;
    // Rewritten paragraphs stand for one another in order.
    const came = removed && parts[n + 1]?.added ? parts[n + 1]!.value : added ? value : [], gone = removed ? value : [];
    if (!added && !removed) out.push(...value.map((words): Run[] => [[0, words]]));
    else for (let k = 0; k < Math.max(came.length, gone.length); k++)
      out.push(phrases(diffWordsWithSpace(gone[k] ?? '', came[k] ?? '').map(({ added, removed, value }): Run => [added ? 1 : removed ? -1 : 0, value])));
  }
  return out;
}

/** Reads the folder's review.json and every file it names. */
export async function readFolder(folder: string): Promise<Review> {
  const path = join(folder, 'review.json'), file = Bun.file(path);
  if (!await file.exists()) throw new Fault(`${path}: no such file. video-review --help shows what it holds.`);
  const json = await file.text();
  // The line of a word, looked for behind the item it belongs to.
  const wrong = (why: string, ...keys: string[]): never => { throw new Fault(`${path}:${lineOf(json, keys.reduce((from, key) => Math.max(from, json.indexOf(JSON.stringify(key), from)), 0))}: ${why}`); };
  let given: unknown;
  // Bun.JSONC.parse names no line, acorn does.
  try { given = Bun.JSONC.parse(json); }
  catch (error) { let at = 0; try { parse(`(${json}\n)`, { ecmaVersion: 'latest' }); } catch (found) { at = (found as { pos: number }).pos - 1; } throw new Fault(`${path}:${lineOf(json, at)}: ${(error as Error).message}`); }
  if (!given || typeof given !== 'object' || Array.isArray(given)) return wrong('it is no { … }');
  const { title, ...named } = given as Record<string, unknown>;
  if (typeof title !== 'string' || !title.trim()) return wrong('it needs a "title"', 'title');
  if (!Object.keys(named).length) wrong('it has no item, such as "Start page": { "Old": "old.png", "1": "new.png" }');

  const pictures: Review['pictures'] = new Map(), items: Item[] = [];
  let versions = 1;
  for (const [name, words] of Object.entries(named)) {
    // An object puts such a key before all others.
    if (/^\d+$/.test(name)) wrong('an item needs a name that is no number, such as "Page 5"', name);
    if (!words || typeof words !== 'object' || Array.isArray(words)) return wrong('an item is { … }', name);
    const item: Item = { name, cells: [] }, texts: string[] = [], tried = async <T>(work: () => T | Promise<T>, ...keys: string[]) => {
      try { return await work(); } catch (error) { if (error instanceof Fault && !error.message.startsWith(folder)) return wrong(error.message, name, ...keys); throw error; }
    };
    const { icon: symbol, view, best, name: shown } = words as Record<string, unknown>;
    if (symbol !== undefined) item.icon = await tried(() => icon(symbol), 'icon');
    if (view !== undefined) item.view = view === 'pair' || view === 'flip' ? view : wrong('view is "pair" or "flip"', name, 'view');
    if (shown !== undefined) item.title = String(shown);
    for (const [version, value] of Object.entries(words)) {
      if (WORDS.includes(version)) continue;
      if (!VERSION.test(version)) wrong(`"${version}" is neither a version (Old, 1, 2, 3) nor one of ${WORDS.join(', ')}`, name, version);
      const { file, icon: symbol } = (typeof value === 'string' ? { file: value } : value ?? {}) as { file?: unknown; icon?: unknown };
      if (typeof file !== 'string' || !FILE.test(file)) return wrong('a version is a .png, .jpg, .svg, .html or .md file', name, version);
      const n = Number(version) || 0, from = await tried(() => inside(folder, file), version), kind = extname(file), bytes = await Bun.file(from).bytes();
      const cell: Cell = item.cells[n] = { same: false, ...(symbol !== undefined && { icon: await tried(() => icon(symbol), version, 'icon') }) };
      versions = Math.max(versions, n + 1);
      if (kind === '.md') { texts[n] = new TextDecoder().decode(bytes); if (!texts[n]!.trim()) throw new Fault(`${from}:1: it is empty`); continue; }
      if (kind === '.svg' || kind === '.html') {
        const text = new TextDecoder().decode(bytes), svg = kind === '.svg', size = sizeOf(text, svg);
        if (!text.trim()) throw new Fault(`${from}:1: it is empty`);
        if (svg && !size) throw new Fault(`${from}:1: an SVG needs a viewBox`);
        cell.html = `<script>__file=${JSON.stringify(basename(from))}</script>${svg ? '<body class="drawing">' : ''}${markup(from, text)}`;
        if (size) cell.size = size;
      } else {
        const { width, height } = await new Bun.Image(bytes).metadata().catch(() => { throw new Fault(`${from}:1: it is no picture`); });
        cell.size = [width, height];
        cell.image = `${Bun.hash(bytes).toString(36)}${kind}`;
        pictures.set(cell.image, { bytes, type: kind === '.png' ? 'image/png' : 'image/jpeg' });
      }
    }
    if (!item.cells.length) wrong(`"${name}" has no version`, name);
    if (texts.length && item.cells.some((cell, n) => cell && texts[n] === undefined)) wrong('a text stands only beside other .md files', name);
    texts.forEach((text, n) => { item.cells[n]!.text = changes(n ? texts[0] ?? text : text, text); });
    // An HTML version without a size of its own takes that of the largest one beside it, or the free size, which a phone has too.
    const sized = item.cells.flatMap(cell => cell?.size ? [cell.size] : []), size: Size = sized.length ? [Math.max(...sized.map(s => s[0])), Math.max(...sized.map(s => s[1]))] : FREE;
    if (!sized.length && !texts.length) item.small = PHONE;
    item.cells = Array.from(item.cells, cell => !cell ? { same: true } : cell.html ? { size, ...cell } : cell);
    if (best !== undefined) {
      if (!VERSION.test(String(best)) || item.cells[Number(best) || 0]?.same !== false) wrong(`"${name}" has no version "${best}"`, name, 'best');
      item.best = Number(best) || 0;
    }
    items.push(item);
  }
  const data: Data = { versions: ['Old', '1', '2', '3', '4', '5', '6', '7', '8', '9'].slice(0, versions), items, frame: page.shell, at: '' };
  data.at = Bun.hash(title + JSON.stringify(data)).toString(36);
  return { title, at: data.at, pictures, script: `window.DATA=${JSON.stringify(data)};document.title=${JSON.stringify(title)}` };
}
