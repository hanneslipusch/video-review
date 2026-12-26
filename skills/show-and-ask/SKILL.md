---
name: show-and-ask
description: Show a person pictures, screens, slides, texts or your own HTML on a page where they pick a version, draw on it and write, and get that back the moment they send. Use when how something looks or reads is theirs to judge, when you have versions to choose from, or when they ask to see it. For motion or a flow, use video-review.
---

# Show and ask

The person looks, presses a version, draws a line, writes a word. You get each of these as a **mark**, change what it asks and answer on the same page. Done when every mark is changed or answered and the person has chosen or said they are finished.

Here `video-review` means the copy that came with this skill, `${CLAUDE_SKILL_DIR}/../../bin/video-review`, by its full path: the shell may find an older one first. If that file does not exist, use the command on `PATH`; when it does not know `open`, update it with `bun add -g github:hanneslipusch/video-review`.

1. **Write a folder** with `review.json` and the files it names; `video-review --help` gives the format. Make one item for each thing to decide. `Old` is how it is today, `1`, `2`, `3` are yours, each a different idea. Screenshot whatever runs already, since the page gives `.html` its own font and colours; write HTML for what does not exist yet, such as a sketch, a chart or a table.
2. **Open it**: `video-review open <folder>` names every fault by file and line, or prints the link.
3. **Look at it yourself** in a browser before anyone else does: every version (the keys `O` for Old, `1`, `2` switch; Enter, `S` and the send button send), at 1430×804 and 384×720, light and dark. Then run `open` again, which names what broke while you looked. Go on when nothing is cut off and every word is readable.
4. **Send the link** with one sentence that says what to decide. A 127.0.0.1 link opens only on this machine, so say so if the person may be elsewhere.
5. **Wait in the background**: run `video-review wait <folder>` as a background command. It exits when the person sends, and that wakes you with their marks. While you wait, the page tells them "Agent has it"; otherwise "Kept for later", and the next `wait` returns it.
6. **Change what they asked**, for each mark. Open its `cutout` to see what the line is on, then its `picture`. A fix goes into the same file, and the open page shows it as soon as you save; another idea gets the next number.
7. **Answer** each mark that has words or a line: `video-review reply <folder> <n> "Row height is 32 px now."` Say in at most 90 characters what is different, or why you left it: that is the one line they see without scrolling. Work longer than 20 minutes needs a reply on the way, since `wait` gives an unanswered mark out again. A pick alone takes no reply. Then wait again (step 5).

## Read a mark

`picks` is the version to go on with. It is null when they pressed none since their last mark on this item, so an earlier pick still stands; without one, nothing is chosen.

- A pick alone is a yes: now it goes into the real product.
- A pick with words or a line on the same version is a yes to the direction: make that change in the folder and show it.
- Words against the pick ("no", "worse") win, and nothing is chosen.
- `version` is what the words and the line are about. Version 3 with `picks: ["2"]` means: go on with 2, and here is a thought about 3.
