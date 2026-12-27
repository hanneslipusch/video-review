import { ICONS, type Icon } from './icons';
import { FPS, PLAYBACK_RATE } from './playback';

// What the voice reads: https://github.com/k2-fsa/sherpa-onnx/blob/v2.0.4/sherpa-onnx/csrc/offline-tts-supertonic-impl.cc#L53
// It tells the language of "na" from each line, which a line of one or two words is too short for.
export const LANGUAGES = 'ar bg cs da de el en es et fi fr hi hr hu id it ja ko lt lv nl pl pt ro ru sk sl sv tr uk vi'.split(' ');
export const CHAPTER_LIMIT = 20, LINK_LABEL_LIMIT = 40;
// Netflix's adult reading speed and shortest subtitle event, in watching time at PLAYBACK_RATE:
// https://partnerhelp.netflixstudios.com/hc/en-us/articles/217350977-English-USA-Timed-Text-Style-Guide
// https://partnerhelp.netflixstudios.com/hc/en-us/articles/215758617-Timed-Text-Style-Guide-General-Requirements
const READING_CHARACTERS_PER_SECOND = 17, SHORTEST_LINE_SECONDS = 5 / 6, SPEECH_TAIL_SECONDS = 0.5;
export type Link = { icon?: Icon; label: string; url: string };
// An image step has no interval: it carries start 0 and end 1, and shows for as long as its line needs.
type Step = { start: number; end: number; chapter: string; text: string; source?: string; notes?: string; links?: Link[] };
export const isImage = (path: string) => /\.(png|jpe?g)$/i.test(path);
type Review = { title: string; language: string; links?: Link[]; steps: Step[] };
export type Chapter = Step & { at: number; until: number; speechSeconds: number };

export function parseReview(value: unknown, duration?: number): Review {
  onlyFields(value, ['title', 'language', 'links', 'steps']);
  if (!value || typeof value !== 'object' || !('title' in value) || !('steps' in value))
    throw new Error('Expected {title, language?, links?, steps: [{start, end, chapter, text, source?, notes?, links?}]}. See video-review --help.');
  if (typeof value.title !== 'string' || !value.title.trim() || value.title.length > 160)
    throw new Error('title must contain 1–160 characters.');
  if (!Array.isArray(value.steps) || !value.steps.length)
    throw new Error('steps must be a nonempty array.');
  let previousEnd = 0;
  const steps = value.steps.map((step: unknown, index: number): Step => {
    onlyFields(step, ['start', 'end', 'chapter', 'text', 'source', 'notes', 'links'], `Step ${index + 1}: `);
    if (!step || typeof step !== 'object' || !('chapter' in step) || !('text' in step))
      throw new Error(`Step ${index + 1} needs chapter and text.`);
    const { chapter, text } = step;
    const source = localPath(step, 'source', index), notes = localPath(step, 'notes', index), links = parseLinks(step, `Step ${index + 1}: `);
    if (source === undefined && duration === undefined)
      throw new Error(`Step ${index + 1} needs a source, or name a <video>.`);
    const image = source !== undefined && isImage(source);
    if (image && ('start' in step || 'end' in step))
      throw new Error(`Step ${index + 1}: an image step takes no start or end; it shows for as long as its line needs.`);
    if (!image && (!('start' in step) || !('end' in step)))
      throw new Error(`Step ${index + 1} needs start and end.`);
    const start = image ? 0 : 'start' in step ? step.start : undefined;
    const end = image ? 1 : 'end' in step ? step.end : undefined;
    if (typeof start !== 'number' || typeof end !== 'number' || !Number.isFinite(start) || !Number.isFinite(end)
      || start < (source === undefined ? previousEnd : 0) || end <= start || end >= 86400 || (source === undefined && end > duration!))
      throw new Error(source === undefined
        ? `Step ${index + 1}: intervals must be ordered, nonoverlapping, and inside 0–${duration!.toFixed(3)} seconds.`
        : `Step ${index + 1}: intervals need finite 0 <= start < end < 86400; end must fit the source.`);
    checkLine(text, index);
    if (typeof chapter !== 'string' || !chapter.trim() || chapter.length > CHAPTER_LIMIT || /[\r\n\u0000-\u001f]|-->/.test(chapter))
      throw new Error(`Step ${index + 1}: chapter must be one line of 1–${CHAPTER_LIMIT} characters without VTT delimiters.`);
    if (source === undefined) previousEnd = end;
    return { start, end, chapter: chapter.trim(), text: text.trim(), ...(source === undefined ? {} : { source }), ...(notes === undefined ? {} : { notes }), ...links };
  });
  return { title: value.title.trim(), language: parseLanguage(value), ...parseLinks(value), steps };
}

export function parseLanguage(value: object): string {
  if (!('language' in value)) return 'na';
  if (typeof value.language !== 'string' || !LANGUAGES.includes(value.language)) throw new Error(`language must be one of ${LANGUAGES.join(', ')}.`);
  return value.language;
}

function onlyFields(owner: unknown, fields: string[], where = '') {
  if (!owner || typeof owner !== 'object') return;
  const unknown = Object.keys(owner).find(field => !fields.includes(field));
  if (unknown !== undefined) throw new Error(`${where}unknown field ${JSON.stringify(unknown)}. Use ${fields.join(', ')}.`);
}

const isIcon = (value: unknown): value is Icon => typeof value === 'string' && Object.hasOwn(ICONS, value);

// The review and each step take the same links.
function parseLinks(owner: object, where = ''): { links?: Link[] } {
  if (!('links' in owner)) return {};
  if (!Array.isArray(owner.links)) throw new Error(`${where}links must be an array of {icon?, label, url}.`);
  return { links: owner.links.map((link: unknown, index): Link => {
    const { icon, label, url } = (link ?? {}) as Record<string, unknown>;
    onlyFields(link, ['icon', 'label', 'url'], `${where}link ${index + 1}: `);
    if (icon !== undefined && !isIcon(icon)) throw new Error(`${where}link ${index + 1} has an unknown icon. Use one of ${Object.keys(ICONS).join(', ')}.`);
    if (typeof label !== 'string' || !label.trim() || label.length > LINK_LABEL_LIMIT || /[\u0000-\u001f]/.test(label))
      throw new Error(`${where}link ${index + 1} needs a label of 1–${LINK_LABEL_LIMIT} characters on one line.`);
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url) || !URL.canParse(url))
      throw new Error(`${where}link ${index + 1} needs a full http or https url.`);
    return { ...(icon === undefined ? {} : { icon }), label: label.trim(), url };
  }) };
}

function localPath(step: object, name: 'source' | 'notes', index: number) {
  const path: unknown = name in step ? Reflect.get(step, name) : undefined;
  if (path !== undefined && (typeof path !== 'string' || !path.trim() || /[\u0000-\u001f]/.test(path)))
    throw new Error(`Step ${index + 1}: ${name} must be a nonempty local file path.`);
  return path;
}

function checkLine(text: unknown, index: number): asserts text is string {
  if (typeof text !== 'string' || !text.trim() || text.length > 320 || /[\r\n\u0000-\u001f]|-->/.test(text))
    throw new Error(`Step ${index + 1}: text must be one line of 1–320 characters without VTT delimiters.`);
}

// Lines alone, to time a recording before it exists.
export function parseLines(value: unknown): string[] {
  if (!value || typeof value !== 'object' || !('steps' in value) || !Array.isArray(value.steps) || !value.steps.length)
    throw new Error('Expected {steps: [{text}]}. See video-review --help.');
  return value.steps.map((step: unknown, index: number) => {
    const text = step && typeof step === 'object' && 'text' in step ? step.text : undefined;
    checkLine(text, index);
    return text.trim();
  });
}

export const lineSeconds = (text: string, speechSeconds: number) =>
  Math.ceil((speechSeconds > 0 ? speechSeconds + SPEECH_TAIL_SECONDS
    : Math.max(SHORTEST_LINE_SECONDS, text.length / READING_CHARACTERS_PER_SECOND) * PLAYBACK_RATE) * FPS - 1e-9) / FPS;

export function pace(steps: Step[], speech: number[]): Chapter[] {
  let at = 0;
  const short: string[] = [];
  const chapters = steps.map((step, index) => {
    const speechSeconds = speech[index]!;
    const needed = lineSeconds(step.text, speechSeconds);
    const footage = step.source !== undefined && isImage(step.source) ? needed : Math.round((step.end - step.start) * FPS) / FPS;
    if (footage < needed - 1e-6) {
      // Speech or reading time grows with the words; the tail after speech and the shortest caption do not.
      const words = step.text.split(/\s+/).length, fixed = speechSeconds > 0 ? SPEECH_TAIL_SECONDS : 0;
      const keep = speechSeconds > 0 || footage >= lineSeconds('', 0) ? Math.floor(words * (footage - fixed) / (needed - fixed)) : 0;
      short.push(`Step ${index + 1}: its line needs ${needed.toFixed(1)} s; its footage is ${footage.toFixed(1)} s. `
        + (keep > 0 ? `Cut about ${words - keep} of its ${words} words, or widen its interval.` : 'Widen its interval, or merge it with the next step.'));
    }
    const chapter = { ...step, at, until: at + footage, speechSeconds };
    at = chapter.until;
    return chapter;
  });
  if (short.length) throw new Error(short.join('\n'));
  return chapters;
}

function vttTime(seconds: number): string {
  const milliseconds = Math.round(seconds * 1000);
  const parts = [Math.floor(milliseconds / 3600000), Math.floor(milliseconds / 60000) % 60, Math.floor(milliseconds / 1000) % 60];
  return parts.map(value => String(value).padStart(2, '0')).join(':') + '.' + String(milliseconds % 1000).padStart(3, '0');
}

export function vtt(cues: { start: number; end: number; text: string; id?: number }[]): string {
  return `WEBVTT\n\n${cues.map(({ start, end, text, id }) =>
    `${id === undefined ? '' : `${id}\n`}${vttTime(start)} --> ${vttTime(end)}\n${text}\n`).join('\n')}`;
}

// Round edges up, so the last chapter reaches the end of the media and the player adds no unlabelled segment.
export const edge = (seconds: number) => Math.ceil(seconds * 1000 - 1e-6) / 1000;

export function chaptersVtt(chapters: Chapter[]): string {
  return vtt(chapters.map((s, i) => ({ id: i + 1, start: edge(s.at), end: edge(s.until), text: s.chapter })));
}
