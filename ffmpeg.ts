import { basename } from 'node:path';

export function requireFFmpeg() {
  for (const tool of ['ffmpeg', 'ffprobe'])
    if (!Bun.which(tool)) throw new Error(`${tool} not found on PATH. Install FFmpeg: https://ffmpeg.org/download.html`);
}

export async function run(command: string[], cwd = '.'): Promise<string> {
  const child = Bun.spawn(command, { cwd, stdout: 'pipe', stderr: 'pipe' });
  const [stdout, stderr, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  if (code !== 0) throw new Error(`${command[0]} failed (${code}): ${stderr.trim()}`);
  return stdout;
}

export async function probe(path: string, video = false): Promise<{ seconds: number; width: number; height: number }> {
  const data = JSON.parse(await run(['ffprobe', '-v', 'error', ...(video ? ['-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration'] : ['-show_entries', 'format=duration']), '-of', 'json', path]));
  const { width = 0, height = 0 } = data.streams?.[0] ?? {};
  if (video && !width) throw new Error('Input contains no video stream.');
  const seconds = Number(data.format?.duration);
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds >= 86400)
    throw new Error(`Cannot read a positive media duration below 24 hours: ${basename(path)}`);
  return { seconds, width, height };
}

export const speechSeconds = async (path: string) => (await probe(path)).seconds;
