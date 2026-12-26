# video-review

Turn an agent's screen recording into a narrated review video that someone can check in under a minute.

![A review page plays a todo app moving an invoice to Friday, with captions on the video. Clicking the step name opens every step beside it, some with links to their code and design. The pull request, issue, design and live preview are linked under the title.](docs/demo.gif)

This review shows a task moved by asking for it, then undone. One command built it from a recording and a `steps.json`.

## Install

You need [Bun](https://bun.sh) and [FFmpeg](https://ffmpeg.org/download.html) with `ffprobe`, `libx264` and `libass` on `PATH`.

In Claude Code, the plugin adds the skill and the `video-review` command:

```sh
claude plugin marketplace add hanneslipusch/agents
claude plugin install video-review@hanneslipusch
```

For other agents, install the skill and the command:

```sh
bunx skills add hanneslipusch/video-review
bun add -g github:hanneslipusch/video-review
```

## Build a review

The skill gives your agent these steps. By hand:

```sh
video-review frames recording.webm --out frames            # one image every 0.5 s, to find each step's times
video-review build recording.webm steps.json --out review
```

In `steps.json`, each step plays its interval of the recording, in seconds, with `text` captioned and spoken throughout. `chapter` labels the progress bar in at most 20 characters.

```json
{
  "title": "Search Wikipedia for FFmpeg",
  "steps": [
    { "start": 0, "end": 5, "chapter": "Search suggested", "text": "Typing FFmpeg suggests the article." },
    { "start": 5, "end": 8, "chapter": "Article opened", "text": "Enter opens it." },
    { "start": 8, "end": 13.5, "chapter": "History shown", "text": "The page scrolls to its history." }
  ]
}
```

An interval must last as long as its line takes to read or hear, and the build names any step that is too short and about how many words to cut. When you record for the review, run `video-review lines steps.json` first: it prints the seconds each line needs. A step can also show another recording or a PNG card, or a panel of Markdown notes. When every step names its own `source`, leave the recording out: `video-review build steps.json --out review`.

`links` point to what a review is about: the pull request, the issue, the code, a live preview. The review and each step take the same list:

```json
"links": [{ "icon": "github", "label": "Issue 7", "url": "https://example.com/issues/7" }]
```

`icon` is optional: a site such as `github`, `gitlab` or `linear`, or a kind such as `pull-request`, `design` or `preview`.

`video-review --help` lists every input and output.

Serve the `review` folder from any static server, because browsers block its player script on `file://`.

## What the reviewer gets

`index.html` plays the review at 1.5×, each step at recorded speed in a 16:9 frame, with its caption on the video at least as long as a reader needs. The player works like YouTube: the control bar names the current step, and clicking it lists them all beside the video, with each step's links. The review's own links sit under its title. A link ending in `#t=42` opens the review at second 42, and the page copies one for the moment you're at, so a comment can point at it. Hovering the progress bar previews a step, and [YouTube's keyboard shortcuts](https://support.google.com/youtube/answer/7631406) work, including <kbd>Ctrl</kbd>+<kbd>←</kbd>/<kbd>→</kbd> between steps; <kbd>?</kbd> lists them. The [Video.js 10](https://videojs.org/) player is bundled, with no CDN.

The folder also holds `video.mp4` for chat, `frames/` with each step's opening, middle and last frame, and `preview.gif` at 2.5× for pages that can't play video, such as a pull request. There, link the page first: GitHub shows a GIF over 5 MiB as a broken image.

## Ask about pictures and pages

For how something looks or reads, a page is quicker than a video. Your agent shows pictures, screens, slides, texts or its own HTML, side by side with how it was. You press the version you want, draw on it, write, and press Enter. The agent gets it at once and answers on the same page, with nothing to copy or paste.

![A page shows a todo app's old and new start page side by side. Above, a red circle is drawn on the new one, and "Less space between these" is typed right beside it. Below, a moment later, the rows are closer and the agent has answered "The rows are 10 px closer now."](docs/ask.png)

The `show-and-ask` skill gives your agent these steps. By hand:

```sh
video-review open todo                       # checks the folder and prints the link
video-review wait todo                       # returns what the person sends, with a picture of the line they drew
video-review reply todo 1 "8 px closer now." # answers on the page
```

`todo/review.json` names the things to look at and their versions, which are PNG, JPG, SVG, HTML or Markdown files:

```json
{
  "title": "Todo app",
  "Start page": { "Old": "old.png", "1": "calm.png", "2": "dense.html", "best": "2" },
  "Welcome text": { "Old": "welcome-old.md", "1": "welcome.md" }
}
```

Saving a file updates the open page. After you send, the page says "Agent has it", or "Kept for later" while no agent waits. A note that gets no answer within 20 minutes goes to the next agent that waits. Everything sent stays in `todo/.feedback`.

One server on `127.0.0.1:8474` shows every opened folder and keeps running in the background. It serves only what a `review.json` names, takes marks only from its own page, and runs the agent's HTML in a closed frame that loads nothing from outside. The licences of what the page contains are at `licenses.txt` beside it.

Two settings are yours to make, in `~/.config/video-review/config.json`:

```json
{
  "feedback": "cat >> $HOME/ideas.jsonl",
  "proxy": "https://review.example.net X-User: me"
}
```

`feedback` adds a button for ideas about this tool, and the command gets each one as JSON on stdin. `proxy` lets you open reviews from another device: it names a proxy of your own that knows who is asking, and the header it sets.

## Voiceover

The build speaks every line with the first provider whose variables are set:

| Provider | Variables | Voice |
|---|---|---|
| [ElevenLabs](https://elevenlabs.io/docs/api-reference/text-to-speech/convert) | `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID` | your voice, with `eleven_v4` |
| [Gemini](https://aistudio.google.com/apikey) | `GEMINI_API_KEY` | Kore |
| [Azure AI Speech](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/rest-text-to-speech) | `AZURE_API_KEY`, `AZURE_RESOURCE_NAME` of an Azure AI Services resource | `en-US-AvaMultilingualNeural` |

If that provider fails, as on Gemini's daily quota, the next one speaks every line, so a review keeps one voice. Only the caption text is sent. Speech is cached per line in `~/.cache/video-review/speech`, or under `$XDG_CACHE_HOME`, and a rebuild stays with the provider that already spoke most lines. With no key set, or with `--captions-only`, the review has captions only.

## Develop

```sh
bun run check
bun run test
claude plugin eval . --allow-tools Bash Write --judge-model sonnet --no-publish
claude --plugin-dir .   # try the plugin from this checkout
```

Commit the generated `bin/video-review` with the source. The evals run each case with and without the skill and bill your Claude account. They judge with Sonnet, because the default Haiku judge fails timelines that match their reference. Their sandbox hides your home directory, so put `bun`, `ffmpeg`, `ffprobe`, and this repo's `bin/` on a `PATH` outside it. Keep private cases in `evals-private/`, which git ignores, and run them with `--eval-dir evals-private`.

[The reviewability eval](evals/reviewability/README.md) measures which review layout helps a reviewer catch a bug.
