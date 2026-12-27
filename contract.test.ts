import { expect, test } from 'bun:test';
import { parseReview, parseLines, pace, chaptersVtt, vtt } from './contract';
import { renderPage } from './page';

test('wrong intervals fail before speech or evidence writes', () => {
  const good = { start: 0, end: 2, chapter: 'Saved value', text: 'Saved.' };
  for (const steps of [[{ ...good, end: 4 }], [{ ...good, start: -1 }], [good, { ...good, start: 1, end: 3 }], [{ ...good, end: NaN }]])
    expect(() => parseReview({ title: 'Review', steps }, 3)).toThrow('intervals');
  expect(() => parseReview({ title: 'Review', steps: [{ ...good, text: 'cue --> injection' }] }, 3)).toThrow('text');
});

test('template tokens, dollar sequences and markup in a review cannot corrupt the page', () => {
  const chapters = [{ at: 0, until: 2, chapter: '{{TITLE}} <b>', links: [{ label: '<i>', url: 'https://example.com/?a="&b' }] }];
  const page = renderPage('<h1>{{TITLE}}</h1>{{ASPECT}} {{CHAPTERS}}', { title: '{{ASPECT}} $& </script>', chapters, width: 1920, height: 1080, tileAt: () => ({ x: 0, y: 0, width: 320, height: 180 }) });
  expect(page).toStartWith('<h1>{{ASPECT}} $&amp; &lt;/script&gt;</h1>16/9 ');
  expect(page).toContain('<b>{{TITLE}} &lt;b&gt;</b>');
  expect(page).toContain('href="https://example.com/?a=&quot;&amp;b" target="_blank" rel="noreferrer">&lt;i&gt;</a>');
});

test('the review and its steps take the same links, and one that could run script is refused', () => {
  const step = { start: 0, end: 1, chapter: 'Saved', text: 'Saved.' }, links = [{ icon: 'issue' as const, label: 'Issue 7', url: 'https://example.com/issues/7' }];
  const review = parseReview({ title: 'Review', links, steps: [{ ...step, links }] }, 1);
  expect([review.links, review.steps[0]!.links]).toEqual([links, links]);
  for (const url of ['javascript:alert(1)', '/issues/7', undefined])
    expect(() => parseReview({ title: 'Review', steps: [{ ...step, links: [{ label: 'Issue', url }] }] }, 1)).toThrow('Step 1: link 1 needs a full http or https url.');
  for (const link of [null, 'Code'])
    expect(() => parseReview({ title: 'Review', links: [link], steps: [step] }, 1)).toThrow('link 1 needs a label');
  for (const icon of ['toString', 'octocat', null])
    expect(() => parseReview({ title: 'Review', links: [{ ...links[0], icon }], steps: [step] }, 1)).toThrow('link 1 has an unknown icon. Use one of github, ');
});

test('VTT tracks preserve optional cue IDs, millisecond rounding and payloads', () => {
  expect(vtt([{ id: 1, start: 2, end: 8.3001, text: 'speech/1.m4a' }, { start: 8.3001, end: 86401.025, text: 'thumbnails.jpg#xywh=0,0,320,240' }]))
    .toBe('WEBVTT\n\n1\n00:00:02.000 --> 00:00:08.300\nspeech/1.m4a\n\n00:00:08.300 --> 24:00:01.025\nthumbnails.jpg#xywh=0,0,320,240\n');
});

test('chapters reach the end of the media, so the player adds no unlabelled gap segment', () => {
  const [chapter] = pace([{ start: 0, end: 46.5333, chapter: 'Saved value', text: 'Saved.' }], [0]);
  expect(chapter!.until).toBeCloseTo(46.5333, 3);
  expect(chaptersVtt([chapter!])).toContain('00:00:00.000 --> 00:00:46.534\nSaved value');
  expect(chaptersVtt([{ ...chapter!, until: 17.2 }])).toContain('--> 00:00:17.200');
});

test('long chapter titles fail with the step and limit before building', () => {
  const step = { start: 0, end: 1, chapter: 'W'.repeat(20), text: 'The saved value appeared.' };
  expect(parseReview({ title: 'Review', steps: [step] }, 2).steps[0]!.chapter).toBe(step.chapter);
  expect(() => parseReview({ title: 'Review', steps: [step, { ...step, start: 1, end: 2, chapter: 'W'.repeat(21) }] }, 2)).toThrow('Step 2: chapter must be one line of 1–20 characters');
});

test('a step shows only its own footage, and the build names every step too short for its line', () => {
  const step = { start: 0, end: 4, chapter: 'Saved value', text: 'The saved value appeared.' };
  const [shown, card] = pace([step, { ...step, source: 'card.png', start: 0, end: 1 }], [0, 6]);
  expect([shown!.at, shown!.until, card!.until - card!.at]).toEqual([0, 4, 6.5]);
  expect(() => pace([step, { ...step, start: 4, end: 5 }, { ...step, start: 5, end: 6 }], [0, 0, 2]))
    .toThrow('Step 2: its line needs 2.2 s; its footage is 1.0 s. Widen its interval, or merge it with the next step.\n'
      + 'Step 3: its line needs 2.5 s; its footage is 1.0 s. Cut about 3 of its 4 words, or widen its interval.');
  expect(() => pace([{ ...step, end: 0.2 }], [0])).toThrow('its footage is 0.2 s. Widen its interval, or merge it with the next step.');
  expect(parseLines({ steps: [{ text: ' Saved. ' }] })).toEqual(['Saved.']);
});

test('a misspelled field is named instead of ignored', () => {
  const step = { start: 0, end: 1, chapter: 'Saved', text: 'Saved.' }, link = { label: 'Issue 7', url: 'https://example.com/issues/7' };
  expect(() => parseReview({ title: 'Review', link: [link], steps: [step] }, 1)).toThrow('unknown field "link". Use title, language, links, steps.');
  expect(() => parseReview({ title: 'Review', steps: [{ ...step, note: 'a.txt' }] }, 1)).toThrow('Step 1: unknown field "note".');
  expect(() => parseReview({ title: 'Review', steps: [{ ...step, links: [{ ...link, icn: 'github' }] }] }, 1)).toThrow('Step 1: link 1: unknown field "icn".');
});
