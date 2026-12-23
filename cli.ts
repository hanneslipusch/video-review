#!/usr/bin/env bun
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { CHAPTER_LIMIT, LINK_LABEL_LIMIT, lineSeconds, parseLines } from './contract';
import { requireFFmpeg, speechSeconds } from './ffmpeg';
import { frames, FRAME_STEP } from './frames';
import { ICONS } from './icons';
import { build, HEIGHT, NOTE_WIDTH, WIDTH } from './review';
import { providers, redact, speakAll, type Provider } from './voiceover';

const usage = `  video-review frames <video> --out <directory>                              find each step's times
  video-review lines <steps.json> [--captions-only]                          time the lines before you record
  video-review build [<video>] <steps.json> --out <directory> [--captions-only]  build the review`;
const help = `video-review: turn recordings into a captioned, spoken review page

${usage}

frames writes one image every ${FRAME_STEP} s of the recording, named by its second (0003.5.jpg),
and sheet-1.jpg, sheet-2.jpg… with 12 labelled frames each, to find the steps at a glance.
Sheets are too small for text: open the full frame at each step's end before writing its caption.
lines prints the seconds each step's line needs, so a recording made for the review can wait that long on each step.
It reads only each step's text, so run it before the times exist.
The recorder, verification, hosting and sharing belong to your workflow.

steps.json: {"title":"Saved settings","steps":[{"start":0,"end":3,"chapter":"Saved value","text":"The saved value appeared."}]}
chapter is a short label of 1–${CHAPTER_LIMIT} characters; text is the caption and the spoken line.
Optional source names another video or a PNG/JPG card, relative to steps.json. Steps without it use <video>
and stay ordered; when every step names one, leave <video> out. Other videos use their own clock and may repeat or reorder. An image step has no start or end:
{"source":"what-changed.png","chapter":"What changed","text":"Watch the attachment when the model switches."}
Optional notes names a Markdown file, relative to steps.json, drawn in a ${NOTE_WIDTH} px panel right of the footage while
its step plays, for what the footage cannot show, such as query counts or logs. It needs Chrome, Chromium, Edge or
Brave outside macOS, must fit ${HEIGHT} px tall, and shows as plain text in timeline.json.
Optional links, on the review or on any step, point to what it is about, such as the pull request, the issue, a live
preview, or the code behind one step: "links":[{"icon":"github","label":"Issue 7","url":"https://example.com/issues/7"}]
The review's links show under its title and a step's in the chapter list. A label is 1–${LINK_LABEL_LIMIT} characters, and anyone
who can open the review sees them. Optional icon is one of
${Object.keys(ICONS).join(', ')}.
Every source fits a ${WIDTH}×${HEIGHT} frame, with bars where its shape differs.
Seconds refer to the source media clock. Each interval plays at original speed, captioned and spoken
for its whole length, and must last as long as its line needs: the build names each step that is too short.
An image step shows for as long as its line needs.

--out <directory>  Required. build deletes and replaces a folder that holds a timeline.json, and refuses any other with files in it;
                   frames writes into any folder and replaces the frame images and sheets already in it.
--captions-only    Build without speech, when the user asks for a silent review.

The build speaks each line into video.mp4 with one provider, in this order of the ones set: ELEVENLABS_API_KEY
with ELEVENLABS_VOICE_ID, GEMINI_API_KEY, AZURE_API_KEY with AZURE_RESOURCE_NAME; one that already spoke most
lines goes first. If one fails, the next speaks every line. Without any, the review is captions-only.
Speech is cached in $XDG_CACHE_HOME/video-review/speech (default ~/.cache), so a rebuild requests only changed lines.
Outputs: index.html, video.mp4, preview.gif (captioned, at 2.5×, for pages that cannot play video), poster.jpg,
captions.vtt, chapters.vtt, thumbnails.vtt, thumbnails.jpg, timeline.json, and frames/*.jpg: per step, the frame
0.1 s in, its middle and its last, with the caption burned in.
index.html#t=42 opens the review at second 42; timeline.json gives each step's second as at.
Source audio is removed. Inputs are never changed.
build prints one JSON object listing the frames. Read each; if one does not show what its caption says, fix steps.json and build again.
Exit 0: done, 1: runtime failure, 2: usage.`;

// build and lines decide alike, so lines times each step as the build will play it.
function voiceProviders(captionsOnly: boolean | undefined): Provider[] {
  if (captionsOnly) return [];
  const list = providers();
  if (!list.length) process.stderr.write('No speech key, so captions only. Deliver this review, and tell the user to set GEMINI_API_KEY from https://aistudio.google.com/apikey, or another provider from video-review --help, and build again for a voiceover.\n');
  return list;
}

async function lines(input: string, voices: Provider[]) {
  if (voices.length) requireFFmpeg();
  const texts = parseLines(JSON.parse(await readFile(input, 'utf8')));
  const spoken = voices.length ? await speakAll(voices, texts, speechSeconds) : undefined;
  const seconds = texts.map((text, index) => lineSeconds(text, spoken?.seconds[index] ?? 0));
  // Round up so a recording that waits this long still covers the line.
  console.log(JSON.stringify({ seconds: seconds.map((s) => Math.ceil(s * 10) / 10) }));
}

try {
  const { values, positionals } = parseArgs({ args: process.argv.slice(2), options: { out: { type: 'string' }, help: { type: 'boolean' }, 'captions-only': { type: 'boolean' } }, allowPositionals: true, strict: true });
  const [command, video, input, ...extra] = positionals;
  if (values.help || !command) {
    console.log(help);
  } else if (command === 'build' && video && values.out && !extra.length) {
    await build(input && video, input ?? video, values.out, voiceProviders(values['captions-only']));
  } else if (command === 'lines' && video && !input && !values.out) {
    await lines(video, voiceProviders(values['captions-only']));
  } else if (command === 'frames' && video && !input && values.out && !values['captions-only']) {
    await frames(video, values.out);
  } else {
    console.error(`Usage:\n${usage}\n\nvideo-review --help explains steps.json and the outputs.`);
    process.exitCode = 2;
  }
} catch (error) {
  // Provider exceptions can embed request headers; surface only a redacted message.
  console.error(`video-review: ${redact(error instanceof Error ? error.message : 'Build failed.')}`);
  process.exitCode = error instanceof Error && 'code' in error && String(error.code).startsWith('ERR_PARSE_ARGS') ? 2 : 1;
}
