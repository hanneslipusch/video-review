import { test, expect } from 'bun:test';
import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseReview } from './contract';

const run = (command: string[]) => {
  const result = spawnSync(command[0]!, command.slice(1), { encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout;
};

test('color metadata changes preserve every interval', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'video-review-media-'));
  try {
    for (const [i, color] of ['blue', 'green', 'red'].entries()) {
      run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', `color=${color}:s=64x48:d=${i === 2 ? 4.4 : 2}:r=30`,
        ...(i === 2 ? ['-colorspace', 'bt470bg', '-color_range', 'tv'] : []),
        '-c:v', 'libx264', '-threads', '1', join(dir, `${i}.mp4`)]);
    }
    await writeFile(join(dir, 'concat.txt'), "file '0.mp4'\nfile '1.mp4'\nfile '2.mp4'\n");
    run(['ffmpeg', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', join(dir, 'concat.txt'), '-c', 'copy', join(dir, 'source.mp4')]);
    await writeFile(join(dir, 'steps.json'), JSON.stringify({ title: 'Metadata transition', steps: [
      { start: 0, end: 2, chapter: 'Blue frame', text: 'Blue stayed.' },
      { start: 2, end: 4, chapter: 'Green frame', text: 'Green showed.', notes: 'notes.md' },
      { start: 4, end: 8.4, chapter: 'Red frame', text: 'Red appeared.' },
    ] }));
    await writeFile(join(dir, 'notes.md'), '| Queries |\n| --- |\n| 3 → 23 |\n');
    const out = join(dir, 'review');
    const build = (destination: string) => run(['bun', 'bin/video-review', 'build', join(dir, 'source.mp4'), join(dir, 'steps.json'), '--out', destination, '--captions-only']);
    build(out);
    const metadata = JSON.parse(run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration:stream=codec_type', '-of', 'json', join(out, 'video.mp4')]));
    expect(Number(metadata.format.duration)).toBeCloseTo(8.4, 1);
    expect(metadata.streams.map((s: { codec_type: string }) => s.codec_type)).toEqual(['video']);
    const preview = JSON.parse(run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'json', join(out, 'preview.gif')]));
    expect(Number(preview.format.duration)).toBeCloseTo(8.4 / 2.5, 0);
    expect((await readdir(join(out, 'frames'))).sort()).toEqual(['1.jpg', '2.jpg', '3.jpg']);
    for (const [i, channel] of [2, 1, 0].entries()) {
      const pixel = join(dir, `${i}.rgb`);
      run(['ffmpeg', '-v', 'error', '-i', join(out, 'frames', `${i + 1}.jpg`), '-vf', 'crop=200:100:380:150,scale=1:1,format=rgb24', '-frames:v', '1', '-threads', '1', '-f', 'rawvideo', pixel]);
      const rgb = await readFile(pixel);
      expect(rgb[channel]!).toBeGreaterThan(Math.max(...rgb.filter((_, index) => index !== channel)));
    }
    // The delivered video shows its caption above the footage, whose own colors are all darker.
    const band = join(dir, 'band.gray');
    run(['ffmpeg', '-v', 'error', '-ss', '1', '-i', join(out, 'video.mp4'), '-vf', 'crop=1920:76:0:0,format=gray', '-frames:v', '1', '-f', 'rawvideo', band]);
    expect(Math.max(...await readFile(band))).toBeGreaterThan(200);
    const timeline = JSON.parse(await readFile(join(out, 'timeline.json'), 'utf8'));
    expect(timeline.steps[1].notes).toBe('| Queries |\n| --- |\n| 3 → 23 |');
    // The note widens the frame by its panel; only the green step's panel holds dark text.
    expect(JSON.parse(run(['ffprobe', '-v', 'error', '-show_entries', 'stream=width', '-of', 'csv=p=0', join(out, 'video.mp4')]))).toBe(2560);
    for (const [i, text] of [[0, false], [1, true], [2, false]] as const) {
      const panel = join(dir, `panel-${i}.gray`);
      run(['ffmpeg', '-v', 'error', '-i', join(out, 'frames', `${i + 1}.jpg`), '-vf', 'crop=280:200:910:40,format=gray', '-frames:v', '1', '-f', 'rawvideo', panel]);
      expect(Math.min(...await readFile(panel)) < 60).toBe(text);
    }
    build(out);
    await writeFile(join(dir, 'notes.txt'), 'keep');
    expect(() => build(dir)).toThrow('not a video-review output');
    expect(await readFile(join(dir, 'notes.txt'), 'utf8')).toBe('keep');
    run(['bun', 'bin/video-review', 'frames', join(dir, 'source.mp4'), '--out', join(dir, 'frames')]);
    const sampled = (await readdir(join(dir, 'frames'))).sort();
    expect([sampled.length, sampled[0], sampled[1], sampled.at(-3), ...sampled.slice(-2)]).toEqual([19, '0000.0.jpg', '0000.5.jpg', '0008.0.jpg', 'sheet-1.jpg', 'sheet-2.jpg']);
    run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'color=s=64x48:d=1:r=30', '-c:v', 'libx264', join(dir, 'short.mp4')]);
    await writeFile(join(dir, 'frames', '10000.0.jpg'), '');
    run(['bun', 'bin/video-review', 'frames', join(dir, 'short.mp4'), '--out', join(dir, 'frames')]);
    expect((await readdir(join(dir, 'frames'))).sort()).toEqual(['0000.0.jpg', '0000.5.jpg', 'sheet-1.jpg']);
  } finally { await rm(dir, { recursive: true, force: true }); }
}, 120_000);

test('a review made only of images builds without a video, and speaks', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'images-test-'));
  try {
    const card = join(dir, 'card.png'), input = join(dir, 'steps.json'), out = join(dir, 'review');
    run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'color=green:s=128x80', '-frames:v', '1', '-update', '1', card]);
    const step = { source: 'card.png', chapter: 'Card', text: 'Shown.' };
    await writeFile(input, JSON.stringify({ title: 'Cards', language: 'en', steps: [step, step] }));
    run(['bun', 'bin/video-review', 'build', input, '--out', out]);
    expect(run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', join(out, 'video.mp4')])).toBe('video\naudio\n');
    expect(JSON.parse(await readFile(join(out, 'timeline.json'), 'utf8')).steps.length).toBe(2);
    expect(() => parseReview({ title: 'Cards', steps: [step, { start: 0, end: 1, chapter: 'Clip', text: 'Shown.' }] })).toThrow('Step 2 needs a source, or name a <video>.');
  } finally { await rm(dir, { recursive: true, force: true }); }
}, 120_000);

test('mixed sources retain image and video outcomes at the main canvas size', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mixed-test-'));
  try {
    // main.mp4 stores 32x48 pixels twice as wide as tall, so players show it at 4:3.
    for (const [name, color, size, sar] of [['main.mp4', 'blue', '32x48', '2'], ['other.mp4', 'red', '48x64', '1'], ['card.png', 'green', '128x80', '1']])
      run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', `color=${color}:s=${size}:d=4:r=30`, '-vf', `setsar=${sar}`, ...(name!.endsWith('.png') ? ['-frames:v', '1', '-update', '1'] : ['-c:v', 'libx264']), '-threads', '1', join(dir, name!)]);
    const step = { start: 0, end: 2, chapter: 'Result', text: 'Shown.' };
    const card = { source: 'card.png', chapter: 'Card', text: 'Shown.' };
    const steps = [card, step, { ...step, source: 'other.mp4', start: 2, end: 4 }, { ...step, source: 'other.mp4' }, card];
    const input = join(dir, 'steps.json'), out = join(dir, 'review');
    const build = () => run(['bun', 'bin/video-review', 'build', join(dir, 'main.mp4'), input, '--out', out, '--captions-only']);
    await writeFile(input, JSON.stringify({ title: 'Mixed', steps }));
    build();
    const timeline = JSON.parse(await readFile(join(out, 'timeline.json'), 'utf8'));
    expect(timeline.sources.length).toBe(3);
    expect(timeline.steps.map((s: { source?: string }) => s.source)).toEqual(['card.png', undefined, 'other.mp4', 'other.mp4', 'card.png']);
    const video = JSON.parse(run(['ffprobe', '-v', 'error', '-show_entries', 'stream=width,height,sample_aspect_ratio', '-of', 'json', join(out, 'video.mp4')]));
    expect(video.streams[0]).toEqual({ width: 1920, height: 1156, sample_aspect_ratio: '1:1' });
    // Strip tiles are about 897x540; x=150 is inside main.mp4's 4:3 picture only when its pixels are widened.
    for (const [i, channel, x] of [[0, 1, 480], [1, 2, 480], [1, 2, 150], [2, 0, 480], [3, 0, 480], [4, 1, 480]] as const) {
      const file = join(dir, `pixel-${i}-${x}.rgb`);
      run(['ffmpeg', '-v', 'error', '-i', join(out, 'frames', `${i + 1}.jpg`), '-vf', `crop=2:2:${x}:200,format=rgb24`, '-frames:v', '1', '-threads', '1', '-f', 'rawvideo', file]);
      const rgb = await readFile(file);
      expect(rgb[channel]!).toBeGreaterThan(Math.max(...rgb.subarray(0, 3).filter((_, j) => j !== channel)));
    }
    // Each step's own second opens that step alone, by link and from the chapter list.
    const server = Bun.serve({ port: 0, fetch: async request => {
      if (request.url.endsWith('/held')) return new Promise<Response>(() => {});
      const file = Bun.file(join(out, new URL(request.url).pathname));
      return await file.exists() ? new Response(file) : new Response(null, { status: 404 });
    } });
    try {
      await using page = new Bun.WebView({ width: 1280, height: 800 });
      const shown = `new Promise(done => { const video = document.querySelector('video'), start = Date.now(); const read = () => {
        const cues = video.textTracks[0].activeCues; if ((video.seeking || !cues?.length) && Date.now() - start < 3000) return setTimeout(read, 50);
        done([[...cues ?? []].map(cue => cue.id).join(), document.querySelector('#chapter').textContent, [...document.querySelectorAll('#chapters li')].findIndex(row => row.ariaCurrent)].join('|')); }; setTimeout(read, 300); })`;
      const open = async (hash: string) => {
        await page.navigate('about:blank');
        await page.navigate(`${server.url}index.html${hash}`);
        return page.evaluate(shown);
      };
      for (const [i, s] of timeline.steps.entries()) {
        const step = `${i + 1}|${s.chapter}|${i}`;
        for (const second of [s.at, s.until - 0.001]) {
          expect(await open(`#t=${second}`)).toBe(step);
          // Playing or dragging the seek bar can stop anywhere within a frame.
          await page.evaluate(`document.querySelector('video').currentTime = ${second + 0.0005}`);
          expect(await page.evaluate(shown)).toBe(step);
          const copied = await page.evaluate(`new Promise(done => { navigator.clipboard.writeText = async link => done(new URL(link).hash); document.querySelector('#copy-link').click(); })`);
          expect(await open(String(copied))).toBe(step);
        }
        await page.evaluate(`document.querySelectorAll('#chapters li>a')[${i}].click()`);
        expect(await page.evaluate(shown)).toBe(step);
      }
      expect(await page.evaluate(`(async () => {
        const video = document.querySelector('video'), button = document.querySelector('#rate'), rates = [];
        for (let i = 0; i < 6; i++) { button.click(); await new Promise(done => setTimeout(done, 100)); rates.push([video.playbackRate, Number(button.dataset.rate)]); }
        return rates; })()`)).toEqual([2, 2.5, 3, 4, 1, 1.5].map(rate => [rate, rate]));
      // Against the frame the browser really shows, from frame edges, where currentTime can name the one beside it, and from the video's end.
      const last = Math.round(timeline.steps.at(-1).until * 30) - 1;
      const wrong = await page.evaluate(`(async () => {
        const video = document.querySelector('video'), wrong = [];
        const after = async act => { const seeked = new Promise(done => video.addEventListener('seeked', done, { once: true })); act(); await seeked;
          // As a seek ends, Chromium can hand over the previous frame for an instant.
          for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
          const frame = new VideoFrame(video), shown = Math.round(frame.timestamp * 30 / 1e6); frame.close(); return shown; };
        const press = code => after(() => document.dispatchEvent(new KeyboardEvent('keydown', { code, cancelable: true })));
        let copied; navigator.clipboard.writeText = async link => { copied = new URL(link).hash; };
        for (const at of [...Array(60).keys(), ${last - 1}, ${last}, ${last + 1}]) {
          const go = () => after(() => { video.currentTime = at / 30; });
          const frame = await go(); document.querySelector('#copy-link').click();
          const back = await press('Comma'); await go(); const on = await press('Period');
          const link = await after(() => { location.hash = ''; location.hash = copied; });
          if ([back, on, link].join() !== [Math.max(0, frame - 1), Math.min(frame + 1, ${last}), frame].join()) wrong.push([at, frame, back, on, link]);
        }
        return wrong; })()`);
      expect(wrong).toEqual([]);
      // Straight after a seek, between fast keys, and before anything has loaded.
      expect(await page.evaluate(`(async () => {
        const video = document.querySelector('video'), frame = () => Math.floor(video.currentTime * 30), copy = () => { document.querySelector('#copy-link').click(); return Math.floor(copied * 30); };
        let copied; navigator.clipboard.writeText = async link => { copied = Number(new URL(link).hash.slice(3)); };
        const press = (code, times) => { for (let i = 0; i < times; i++) document.dispatchEvent(new KeyboardEvent('keydown', { code, cancelable: true })); };
        const seeked = new Promise(done => video.addEventListener('seeked', done, { once: true })); video.currentTime = 40.5 / 30; await seeked;
        const result = [copy()]; press('Period', 10); result.push(frame(), copy()); press('Comma', 3); result.push(frame());
        video.src = '/held'; location.hash = ''; location.hash = '#t=1.05'; await new Promise(done => setTimeout(done)); result.push(copy()); press('Period', 1); result.push(frame());
        return result; })()`)).toEqual([40, 50, 50, 47, 31, 32]);
    } finally { await server.stop(true); }
    expect(await readFile(join(out, 'vendor', 'lucide-LICENSE.txt'), 'utf8')).toContain('Cole Bemis');
    await writeFile(join(out, 'steps.json'), JSON.stringify({ title: 'Inside', steps: [step] }));
    await writeFile(join(out, 'note.md'), 'Kept.');
    await writeFile(join(dir, 'noted.json'), JSON.stringify({ title: 'Noted', steps: [{ ...step, notes: 'review/note.md' }] }));
    for (const [inside, target, reason] of [[input, input, 'not a directory'], [join(out, 'steps.json'), out, 'holds the input steps.json'], [join(dir, 'noted.json'), out, 'holds the input note.md']])
      expect(() => run(['bun', 'bin/video-review', 'build', join(dir, 'main.mp4'), inside!, '--out', target!, '--captions-only'])).toThrow(reason!);
    await writeFile(join(dir, 'long.md'), '- line\n'.repeat(60));
    for (const invalid of [{ ...step, source: 'other.mp4', end: 5 }, { ...card, start: 0 }, { ...step, notes: 'long.md' }]) {
      await writeFile(input, JSON.stringify({ title: 'Invalid', steps: [invalid] }));
      expect(build).toThrow();
      expect(JSON.parse(await readFile(join(out, 'timeline.json'), 'utf8')).title).toBe('Mixed');
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
}, 120_000);

test('a review longer than one frame-picking run keeps every step its own frames', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'long-test-'));
  try {
    for (const color of ['red', 'green'])
      run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', `color=${color}:s=64x48`, '-frames:v', '1', '-update', '1', join(dir, `${color}.png`)]);
    run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'color=blue:s=64x48:d=1:r=30', '-c:v', 'libx264', '-threads', '1', join(dir, 'main.mp4')]);
    const steps = Array.from({ length: 34 }, (_, i) => ({ source: i % 2 ? 'green.png' : 'red.png', chapter: `Step ${i + 1}`, text: 'Shown.' }));
    const input = join(dir, 'steps.json'), out = join(dir, 'review');
    await writeFile(input, JSON.stringify({ title: 'Long', steps }));
    run(['bun', 'bin/video-review', 'build', join(dir, 'main.mp4'), input, '--out', out, '--captions-only']);
    expect((await readdir(join(out, 'frames'))).length).toBe(34);
    for (const [step, channel] of [[1, 0], [34, 1]] as const) {
      const file = join(dir, `${step}.rgb`);
      run(['ffmpeg', '-v', 'error', '-i', join(out, 'frames', `${step}.jpg`), '-vf', 'crop=2:2:480:200,format=rgb24', '-frames:v', '1', '-f', 'rawvideo', file]);
      const rgb = await readFile(file);
      expect(rgb[channel]!).toBeGreaterThan(Math.max(...rgb.subarray(0, 3).filter((_, j) => j !== channel)));
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
}, 120_000);
