#!/usr/bin/env bun
import { readFile, realpath } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { CHAPTER_LIMIT, LINK_LABEL_LIMIT, lineSeconds, parseLines } from './contract';
import { reply, takeFaults, wait } from './feedback';
import { requireFFmpeg, speechSeconds } from './ffmpeg';
import { frames, FRAME_STEP } from './frames';
import { ICONS } from './icons';
import { build, HEIGHT, NOTE_WIDTH, WIDTH } from './review';
import { attend, open, serve } from './serve';
import { providers, redact, speakAll, type Provider } from './voiceover';

const usage = `  video-review frames <video> --out <directory>                              find each step's times
  video-review lines <steps.json> [--captions-only]                          time the lines before you record
  video-review build [<video>] <steps.json> --out <directory> [--captions-only]  build the review

  video-review open <folder>                show pictures, slides, texts or HTML on a page to choose, draw and write on
  video-review wait <folder>                block until the person sends, then print what they sent
  video-review reply <folder> <n> "<text>"  answer their mark n on the page`;
const help = `video-review: turn recordings into a captioned, spoken review page, or ask a person about pictures and pages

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

open shows a folder that holds review.json and the files it names. Each item is one thing to look at, in its versions:
{"title":"Todo app","Start page":{"icon":"list-todo","best":"2","Old":"old.png","1":"calm.png","2":"dense.html"},
 "Welcome text":{"Old":"welcome-old.md","1":"welcome.md"}}
A version is Old (how it was) or 1 to 9, and a .png, .jpg, .svg, .html or .md file, or {"file":"dark.png","icon":"moon"}.
A file that lies outside the folder, also through a symlink, is refused. All other words of an item are optional:
best   the version you suggest
view   "pair" shows Old and new side by side, for a changed layout; "flip" shows one, large, in the same place, for
       text to read or a small shift. Without it the page decides by size.
name   what the page calls the item, where it differs from its key
icon   a name from https://lucide.dev/icons, for items that differ in kind (chart, map, screen)
.md files show as text, with the words that changed since Old marked; they stand only beside other .md files.
.html is for what you draw for this review; show a screen that exists as a screenshot. Write only what belongs in the
body, with its own <style> and <script>. Font, light and dark, h1, table, button and
input look right already. Colours: var(--ink), var(--moss) quiet, var(--fill) bars, var(--line) hairlines, var(--paper),
var(--rose) accent. An icon: <i data-lucide="map"></i>. It has to fit 960×540, and 360×480 on a phone
(@media (max-width:500px)), or sets a size: <meta name="viewport" content="width=800,height=600">. Beside pictures it
gets their size. It loads nothing from outside: put data and pictures (data:) into the file.
open names each fault by file and line, and what broke in your .html while the page was looked at. Saving a file updates
the open page. One server on 127.0.0.1 serves every opened folder and keeps running.

wait prints {"marks":[{"n":3,"item":"Start page","version":"2","text":"Less space here","quote":null,"picks":["2"],
"theme":"dark","picture":"….jpg","cutout":"….jpg"}]}. text, picture and cutout are about version; both pictures hold the
person's red line, cutout only the part around it. Where a browser cannot draw them, or the version ended above a line
since, strokes has the line's points in pixels of the version and size how large that is. quote is the paragraph of a
text they wrote about. picks is the version to go on with, null when they pressed none since their last mark on this
item. A mark is given once, also when it was sent while nobody waited, and again when its words or line got no reply for
20 minutes. The page says "Agent has it" from wait to reply, and "Kept for later" while no agent waits. Everything sent
stays in the folder's .feedback, which no command deletes.

$XDG_CONFIG_HOME/video-review/config.json (default ~/.config) holds the person's settings, all optional:
port      the server's port, 8474 unless set; one that runs keeps its own
feedback  a shell command, such as "cat >> $HOME/ideas.jsonl". The page then has a button for feedback on this tool, and
          the command gets each one as JSON on stdin.
proxy     "https://review.example.net X-User: me": the address of a proxy they run in front of the server, which open
          then prints, and a header with its value that every request has to carry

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
  } else if (command === 'open' && video && !input) {
    const folder = await realpath(video);
    console.log(await open(folder));
    const faults = takeFaults(folder);
    if (faults) console.error(`Broke on the page since the last open:\n${faults}`);
  } else if (command === 'wait' && video && !input) {
    const folder = await realpath(video), done = new AbortController();
    void attend(folder, done.signal);
    console.log(JSON.stringify({ marks: await wait(folder) }, null, 1));
    done.abort();
  } else if (command === 'reply' && video && input && extra.length === 1 && extra[0]!.trim()) {
    reply(await realpath(video), input, extra[0]!);
  } else if (command === 'serve' && !video) {
    serve();
  } else {
    console.error(`Usage:\n${usage}\n\nvideo-review --help explains steps.json, review.json and the outputs.`);
    process.exitCode = 2;
  }
} catch (error) {
  // Provider exceptions can embed request headers; surface only a redacted message.
  console.error(`video-review: ${redact(error instanceof Error ? error.message : 'Build failed.')}`);
  process.exitCode = error instanceof Error && 'code' in error && String(error.code).startsWith('ERR_PARSE_ARGS') ? 2 : 1;
}
