import { mkdir, rename, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { run } from './ffmpeg';

// Runs Supertonic 3 on the CPU: https://k2-fsa.github.io/sherpa/onnx/tts/supertonic.html
const ENGINE = 'sherpa-onnx-node@2.0.4';
const MODEL = 'csukuangfj2/sherpa-onnx-supertonic-3-tts-int8-2026-05-11', REVISION = 'cca5a0e6c96e1d2c720986bf7e75fcc81dee3ae4';
const FILES = {
  durationPredictor: 'duration_predictor.int8.onnx', textEncoder: 'text_encoder.int8.onnx', vectorEstimator: 'vector_estimator.int8.onnx',
  vocoder: 'vocoder.int8.onnx', ttsJson: 'tts.json', unicodeIndexer: 'unicode_indexer.bin', voiceStyle: 'voice.bin',
};
// Speech recognition misread it least in English and German, against voices 0, 2 and 7.
const VOICE = 5;

type Speech = { samples: Float32Array; sampleRate: number };
type Engine = { OfflineTts: new (config: object) => { generate(request: object): Speech } };

export async function speakAll(texts: string[], lang: string) {
  const directory = await install().catch((error: unknown) => {
    throw new Error(`Cannot download the voice: ${error instanceof Error ? error.message : error}. Build with --captions-only, deliver it, and tell the user what to fix for a voiceover.`);
  });
  const { OfflineTts }: Engine = require(join(directory, 'node_modules', 'sherpa-onnx-node'));
  const supertonic = Object.fromEntries(Object.entries(FILES).map(([key, file]) => [key, join(directory, file)]));
  const tts = new OfflineTts({ model: { supertonic, numThreads: 4 } });
  return texts.map((text, index) => {
    process.stderr.write(`Voiceover ${index + 1}/${texts.length}\n`);
    const { samples, sampleRate } = tts.generate({ text, generationConfig: { sid: VOICE, numSteps: 8, speed: 1, extra: { lang } } });
    return { samples, sampleRate, seconds: samples.length / sampleRate };
  });
}

// Cache location: https://specifications.freedesktop.org/basedir-spec/latest/
async function install(): Promise<string> {
  const directory = resolve(process.env['XDG_CACHE_HOME'] || join(homedir(), '.cache'), 'video-review', `${ENGINE}-${REVISION.slice(0, 7)}`);
  const installed = () => Bun.file(join(directory, 'package.json')).exists();
  if (await installed()) return directory;
  process.stderr.write('Downloading the voice, 180 MB, once\n');
  const partial = `${directory}.partial-${process.pid}`;
  await mkdir(partial, { recursive: true });
  try {
    // Without its own package.json, bun add installs into a parent folder that has one.
    await Bun.write(join(partial, 'package.json'), '{}');
    await run([process.execPath, 'add', ENGINE], partial);
    await Promise.all(Object.values(FILES).map(async file => {
      const response = await fetch(`https://huggingface.co/${MODEL}/resolve/${REVISION}/${file}`);
      if (!response.ok) throw new Error(`${response.url} answered HTTP ${response.status}`);
      await Bun.write(join(partial, file), response);
    }));
    // A build running beside this one can have finished first.
    await rename(partial, directory).catch(async (error: unknown) => { if (!await installed()) throw error; });
  } finally { await rm(partial, { recursive: true, force: true }); }
  return directory;
}
