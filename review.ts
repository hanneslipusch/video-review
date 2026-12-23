import { mkdir, readdir, realpath, rename, rm, readFile, writeFile, stat } from 'node:fs/promises';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { assets, template } from './assets.generated';
import { speakAll, type Provider } from './voiceover';
import { isImage, parseReview, pace, vtt, chaptersVtt } from './contract';
import { notePage, renderPage } from './page';
import { probe, requireFFmpeg, run, speechSeconds } from './ffmpeg';
import { FPS } from './playback';

const PREVIEW_RATE = 2.5, THUMBNAIL_SECONDS = 2;
// A 16:9 frame fills common screens in fullscreen; every source fits inside it.
export const WIDTH = 1920, HEIGHT = 1080;
// A review with notes widens its frame by a panel on the right, so the footage keeps its size.
export const NOTE_WIDTH = 640;
const NOTE_BACKGROUND = '#f7f8f6';

// Every video and image a review shows, by path, with the steps that show it.
type Media = Map<string, { image: boolean; seconds: number; sha256: string; steps: number[] }>;

async function sha256(path: string): Promise<string> {
  const hasher = createHash('sha256');
  for await (const chunk of createReadStream(path)) hasher.update(chunk);
  return hasher.digest('hex');
}

export async function build(video: string | undefined, input: string, destination: string, voices: Provider[]) {
  requireFFmpeg();
  const source = video && await realpath(video);
  const target = resolve(destination);
  const duration = source ? (await probe(source, true)).seconds : undefined;
  const review = parseReview(JSON.parse(await readFile(input, 'utf8')), duration);
  // Each source is one ffmpeg input, split once per step that shows it.
  const media: Media = new Map();
  for (const [index, step] of review.steps.entries()) {
    const path = step.source === undefined ? source! : await realpath(resolve(dirname(resolve(input)), step.source));
    let entry = media.get(path);
    if (!entry) {
      const image = isImage(path);
      if (image) {
        const data: { streams?: { codec_name: string; width: number }[] } = JSON.parse(await run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height', '-of', 'json', path]));
        const stream = data.streams?.[0];
        if (!stream?.width || !['png', 'mjpeg'].includes(stream.codec_name)) throw new Error(`Invalid PNG/JPG image: ${basename(path)}`);
      }
      entry = { image, seconds: image ? Infinity : path === source ? duration! : (await probe(path, true)).seconds, sha256: await sha256(path), steps: [] };
      media.set(path, entry);
    }
    if (step.end > entry.seconds)
      throw new Error(`Step ${index + 1}: end exceeds ${basename(path)} duration.`);
    entry.steps.push(index);
  }
  const inputs = [await realpath(input), ...(source ? [source] : []), ...media.keys()];
  // From here on a step's notes hold the Markdown itself, which the panel draws and timeline.json carries.
  for (const [index, step] of review.steps.entries()) {
    if (step.notes === undefined) continue;
    const path = resolve(dirname(resolve(input)), step.notes);
    step.notes = (await readFile(path, 'utf8').catch(() => { throw new Error(`Step ${index + 1}: cannot read notes ${path}.`); })).trim();
    if (!step.notes) throw new Error(`Step ${index + 1}: notes ${path} is empty.`);
    inputs.push(await realpath(path));
  }
  // Fail before paid speech when this FFmpeg lacks libx264.
  await run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'color=s=2x2:d=0.04', '-c:v', 'libx264', '-f', 'null', '-']);
  const existing = await readdir(target).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; return null; });
  if (existing?.length && !existing.includes('timeline.json'))
    throw new Error(`${target} exists and is not a video-review output. Choose another --out directory.`);
  if (existing) for (const path of inputs)
    if (path.startsWith(await realpath(target) + sep)) throw new Error(`${target} holds the input ${basename(path)}, which building there would delete. Choose another --out directory.`);
  // Build beside the target, so a failed rebuild keeps the previous review.
  const output = `${target}.partial-${process.pid}`;
  await mkdir(dirname(target), { recursive: true });
  await mkdir(output);
  try {
    await mkdir(join(output, 'frames'));
    const panels = await drawNotes(review.steps, output);
    const width = panels.some(Boolean) ? WIDTH + NOTE_WIDTH : WIDTH;
    const spoken = voices.length ? await speakAll(voices, review.steps.map(step => step.text), speechSeconds) : undefined;
    const speech = spoken?.paths ?? [];
    const lengths = spoken?.seconds ?? review.steps.map(() => 0);
    const timeline = pace(review.steps, lengths);
    const total = timeline.at(-1)!.until;
    await renderVideo(join(output, 'video.mp4'), media, timeline, speech, panels, width);
    const rendered = (await probe(join(output, 'video.mp4'), true)).seconds;
    if (Math.abs(rendered - total) > 0.1)
      throw new Error(`Rendered duration ${rendered.toFixed(3)}s differs from the planned ${total.toFixed(3)}s. The recording may change frame properties midstream.`);
    await writeFile(join(output, 'captions.vtt'), vtt(timeline.map((s, i) => ({ id: i + 1, start: s.at, end: s.until, text: s.text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') })),
      // Captions centre on the footage, clear of the notes panel.
      width > WIDTH ? `position:${100 * WIDTH / 2 / width}% size:${100 * WIDTH / width}%` : ''));
    await writeFile(join(output, 'chapters.vtt'), chaptersVtt(timeline));
    // GitHub plays only videos uploaded in its web editor, so pages embed this instead: https://ffmpeg.org/ffmpeg-filters.html#subtitles
    // libass ignores VTT cue settings and measures margins against a 384-unit-wide script: https://ffmpeg.org/ffmpeg-filters.html#subtitles-1
    const captioned = width > WIDTH ? `subtitles=captions.vtt:force_style='MarginR=${Math.round(384 * NOTE_WIDTH / width)}'` : 'subtitles=captions.vtt';
    await run(['ffmpeg', '-v', 'error', '-i', 'video.mp4', '-vf', `${captioned},setpts=PTS/${PREVIEW_RATE},fps=10,scale=-2:'min(540,ih)':flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`, 'preview.gif'], output);
    // Three frames per step, with the caption burned in: the start, the middle and the last.
    // The start is 0.1 s in, since libass times captions to 1/100 s and can show the previous one first.
    // ffmpeg rejects an expression of more than 100 terms (stack_index in libavutil/eval.c), so 33 steps per run.
    for (let first = 0; first < timeline.length; first += 33) {
      const picks = timeline.slice(first, first + 33).flatMap(s => [s.at + 0.1, (s.at + s.until) / 2, s.until - 1 / FPS].map(t => `eq(n,${Math.round(t * FPS)})`));
      await run(['ffmpeg', '-v', 'error', '-i', 'video.mp4', '-vf', `${captioned},select='${picks.join('+')}',scale=-2:'min(540,ih)',tile=3x1:padding=8:color=white`,
        '-fps_mode', 'vfr', '-q:v', '3', '-start_number', String(first + 1), join('frames', '%d.jpg')], output);
    }
    for (const [index] of timeline.entries())
      if (!(await stat(join(output, 'frames', `${index + 1}.jpg`)).catch(() => null))?.size) throw new Error(`Frames for step ${index + 1} are missing.`);
    await run(['ffmpeg', '-v', 'error', '-ss', String(timeline[0]!.until - 0.1), '-i', 'video.mp4', '-frames:v', '1', '-update', '1', '-q:v', '2', 'poster.jpg'], output);
    const count = Math.ceil(total / THUMBNAIL_SECONDS), columns = Math.min(10, count), rows = Math.ceil(count / columns);
    const tileHeight = 180, tileWidth = 2 * Math.round(tileHeight / 2 * width / HEIGHT);
    const tile = (i: number) => ({ x: (i % columns) * tileWidth, y: Math.floor(i / columns) * tileHeight, width: tileWidth, height: tileHeight });
    await run(['ffmpeg', '-v', 'error', '-i', 'video.mp4', '-vf', `fps=1/${THUMBNAIL_SECONDS}:start_time=0:round=up,scale=${tileWidth}:${tileHeight},tile=${columns}x${rows}`,
      '-frames:v', '1', '-update', '1', '-threads', '1', '-q:v', '2', 'thumbnails.jpg'], output);
    if (!(await stat(join(output, 'thumbnails.jpg'))).size) throw new Error('Thumbnail sprite is empty.');
    await writeFile(join(output, 'thumbnails.vtt'), vtt(Array.from({ length: count }, (_, i) => ({
      start: i * THUMBNAIL_SECONDS, end: Math.min(total, (i + 1) * THUMBNAIL_SECONDS), text: `thumbnails.jpg#xywh=${Object.values(tile(i)).join()}` }))));
    const manifest = { title: review.title, links: review.links, sources: [...media].map(([path, { sha256 }]) => ({ file: basename(path), sha256 })), voiceover: spoken?.voice ?? null,
      steps: timeline.map(({ start, end, ...step }) => step.source !== undefined && isImage(step.source) ? step : { start, end, ...step }) };
    await writeFile(join(output, 'timeline.json'), JSON.stringify(manifest, null, 2) + '\n');
    await mkdir(join(output, 'vendor'));
    for (const [name, content] of Object.entries(assets)) await writeFile(join(output, 'vendor', name), Buffer.from(content, 'base64'));
    await writeFile(join(output, 'index.html'), renderPage(template, { ...review, chapters: timeline, width, height: HEIGHT, tileAt: seconds => tile(Math.ceil(seconds / THUMBNAIL_SECONDS) - 1) }));
    await rm(join(output, 'notes'), { recursive: true, force: true });
    await rm(target, { recursive: true, force: true });
    await rename(output, target);
    console.log(JSON.stringify({ player: join(target, 'index.html'), video: join(target, 'video.mp4'), preview: join(target, 'preview.gif'), frames: timeline.map((_, i) => join(target, 'frames', `${i + 1}.jpg`)) }));
  } catch (error) {
    await rm(output, { recursive: true, force: true });
    throw error;
  }
}

// One encode plays every step's footage beside its notes panel, under its spoken line.
async function renderVideo(output: string, media: Media, timeline: ReturnType<typeof pace>, speech: string[], panels: (string | undefined)[], width: number) {
  const voiceover = speech.length > 0;
  const args = ['ffmpeg', '-v', 'error'];
  // -reinit_filter 0 keeps every interval when color metadata changes midstream: https://ffmpeg.org/ffmpeg.html#Advanced-options
  for (const [path, { image }] of media) args.push(...(image ? ['-loop', '1', '-framerate', String(FPS)] : []), '-reinit_filter:v', '0', '-i', path);
  for (const path of speech) args.push('-i', path);
  const panelInputs = new Map<number, number>();
  for (const [index, path] of panels.entries()) {
    if (!path) continue;
    panelInputs.set(index, media.size + speech.length + panelInputs.size);
    args.push('-loop', '1', '-framerate', String(FPS), '-i', path);
  }
  const filters: string[] = [];
  // One encode avoids concatenated AAC priming offsets: https://ffmpeg.org/ffmpeg-filters.html#concat
  for (const [inputIndex, { steps }] of [...media.values()].entries())
    filters.push(`[${inputIndex}:v]split=${steps.length}${steps.map(i => `[source${i}]`).join('')}`);
  for (const [index, step] of timeline.entries()) {
    const length = step.until - step.at;
    // Non-square pixels widen to their display shape first; the clone pad only fills a frame lost to rounding.
    const footage = `[source${index}]trim=start=${step.start}:end=${step.start + length},setpts=PTS-STARTPTS,fps=${FPS},scale=trunc(iw*sar/2)*2:ih,scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=decrease,pad=${WIDTH}:${HEIGHT}:(ow-iw)/2:(oh-ih)/2,setsar=1,tpad=stop_mode=clone:stop_duration=0.1,trim=duration=${length},setpts=PTS-STARTPTS`;
    const panel = panelInputs.get(index);
    if (panel !== undefined) filters.push(`${footage}[f${index}]`, `[${panel}:v]scale=${NOTE_WIDTH}:${HEIGHT},setsar=1,format=yuv420p,trim=duration=${length},setpts=PTS-STARTPTS[n${index}]`, `[f${index}][n${index}]hstack[v${index}]`);
    else filters.push(`${footage}${width > WIDTH ? `,pad=${width}:${HEIGHT}:0:0:${NOTE_BACKGROUND}` : ''}[v${index}]`);
    if (voiceover) filters.push(`[${media.size + index}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,apad,atrim=duration=${length},asetpts=PTS-STARTPTS[a${index}]`);
  }
  filters.push(`${timeline.map((_, i) => `[v${i}]${voiceover ? `[a${i}]` : ''}`).join('')}concat=n=${timeline.length}:v=1:a=${voiceover ? 1 : 0}[v]${voiceover ? '[a]' : ''}`);
  await run([...args, '-filter_complex_threads', '2', '-filter_complex', filters.join(';'), '-map', '[v]', ...(voiceover ? ['-map', '[a]'] : ['-an']), '-c:v', 'libx264', '-threads', '2', '-preset', 'fast', '-crf', '24', '-pix_fmt', 'yuv420p', ...(voiceover ? ['-c:a', 'aac', '-b:a', '96k'] : []), '-movflags', '+faststart', output]);
}

// Each note becomes a NOTE_WIDTH×HEIGHT image, drawn by Bun's headless browser: https://bun.com/docs/runtime/webview
async function drawNotes(steps: { chapter: string; notes?: string }[], output: string): Promise<(string | undefined)[]> {
  if (steps.every(step => step.notes === undefined)) return [];
  await mkdir(join(output, 'notes'));
  await using view = new Bun.WebView({ width: NOTE_WIDTH, height: HEIGHT });
  // Chrome takes the constructor's size as its window, so the page would get less; resize sets the page itself,
  // once a page is open.
  await view.navigate('about:blank');
  await view.resize(NOTE_WIDTH, HEIGHT);
  const panels: (string | undefined)[] = [];
  for (const [index, step] of steps.entries()) {
    if (step.notes === undefined) { panels.push(undefined); continue; }
    await view.navigate(`data:text/html;base64,${Buffer.from(notePage(step.chapter, step.notes, NOTE_BACKGROUND)).toString('base64')}`);
    if (await view.evaluate(`document.documentElement.scrollHeight > ${HEIGHT} || document.documentElement.scrollWidth > ${NOTE_WIDTH}`))
      throw new Error(`Step ${index + 1}: notes overflow the ${NOTE_WIDTH}×${HEIGHT} px panel. Shorten them or break long lines.`);
    const path = join(output, 'notes', `${index + 1}.png`);
    await writeFile(path, await view.screenshot({ encoding: 'buffer' }));
    panels.push(path);
  }
  return panels;
}
