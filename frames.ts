import { mkdir, readdir, realpath, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { probe, requireFFmpeg, run } from './ffmpeg';

export const FRAME_STEP = 0.5;

export async function frames(video: string, destination: string) {
  requireFFmpeg();
  const output = resolve(destination);
  const { seconds } = await probe(await realpath(video), true);
  await mkdir(output, { recursive: true });
  // An earlier, longer recording's frames and sheets would read as this one's.
  for (const name of await readdir(output)) if (/^(\d+\.\d|sheet-\d+)\.jpg$/.test(name)) await rm(join(output, name));
  // The fps filter pads past the end; stop at the last timestamp inside the recording.
  const sample = `fps=${1 / FRAME_STEP}:start_time=0,trim=end_frame=${Math.floor(seconds / FRAME_STEP) + 1},format=yuv420p`;
  await run(['ffmpeg', '-v', 'error', '-y', '-reinit_filter:v', '0', '-i', video, '-vf', sample, '-q:v', '3', join(output, 'frame-%d.jpg')]);
  // One overview image per 12 frames, each labelled with its time: https://ffmpeg.org/ffmpeg-filters.html#drawtext-1
  await run(['ffmpeg', '-v', 'error', '-y', '-reinit_filter:v', '0', '-i', video, '-vf', `${sample},scale=480:-2,`
    + "pad=iw:ih+22:0:0:white,drawtext=text='%{pts\\:hms}':fontsize=18:x=4:y=h-20:fontcolor=black,tile=3x4:padding=4:color=white",
    '-q:v', '3', join(output, 'sheet-%d.jpg')]);
  const files = await readdir(output);
  const written = files.filter(name => /^frame-\d+\.jpg$/.test(name));
  for (const name of written) {
    const at = (Number(name.slice(6, -4)) - 1) * FRAME_STEP;
    await rename(join(output, name), join(output, `${at.toFixed(1).padStart(6, '0')}.jpg`));
  }
  const sheets = files.filter(name => /^sheet-\d+\.jpg$/.test(name)).sort((a, b) => Number(a.slice(6, -4)) - Number(b.slice(6, -4)));
  console.log(JSON.stringify({ frames: output, count: written.length, every: FRAME_STEP, seconds, sheets: sheets.map(name => join(output, name)) }));
}
