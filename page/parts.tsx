import { createElement, Fragment } from 'preact';
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { about, items, kinds, now, pictured, plain, side, versions, wanted } from './data';
import { beside } from './beside';
import { tell, toggled, told } from './feedback';
import { keyed } from './keys';
import { field, phone, room, still, toField, type Part } from './layout';
import { hold, Icon, Shape, Picture } from './picture';
import { act, at, done, drafts, drawn, enlarge, erase, failed, go, inked, note, notes, opened, paragraphs, pencil, pick, places, press, quote, seen, sent, shown, todo, unsent, waiting, write, writing, type Note } from './store';
import { around, cellOf, hidden, laid } from './shot';
import type { Mark, Point, Run } from './types';
import { swap, swaps, view } from './view';
import { nameOf, placeOf, say, titleOf } from './words';

/** The one shape of this tool. Solid: you chose it, or it is ready to go. A thin outline: it shows, and you have not chosen yet. */
const Key = ({ children }: { children?: ComponentChildren }) => <span class="key">{children}</span>;

/** A line of yours for a version that does not show, or in grey a note. */
const Sign = ({ line }: { line: boolean }) => <svg class={line ? 'sign line' : 'sign'} viewBox="0 0 14 6"><path d={line ? 'M1 4Q4 0 7 3T13 2' : 'M1 5H13'} /></svg>;

/** You chose a version here. */
const Tick = () => <svg class="tick" viewBox="0 0 14 14"><path d="M2.5 7.5l3 3 6-7" /></svg>;

/** The items by name, each with a tick once you chose, or a sign for what waits there without a choice or out of sight: pale until all of it is sent. One that does not fit whole is not drawn until you scroll. */
export function Names() {
  const box = useRef<HTMLElement>(null), { w } = room.value;
  const whole = () => box.current?.querySelectorAll('button').forEach(t => { const { scrollLeft: from, clientWidth: w } = box.current!; const seen = t.offsetWidth > w || t.offsetLeft >= from - 1 && t.offsetLeft + t.offsetWidth <= from + w + 1; t.style.opacity = seen ? '' : '0'; t.tabIndex = seen ? 0 : -1; });
  // Only this row moves, never the page.
  useLayoutEffect(() => { const e = box.current, t = e?.querySelector<HTMLElement>('[aria-current=true]'); if (e && t) e.scrollLeft = Math.max(t.offsetLeft + t.offsetWidth - e.clientWidth, Math.min(e.scrollLeft, t.offsetLeft)); void document.fonts.ready.then(whole); }, [at.value, w]);
  useLayoutEffect(whole);
  // Asks for `now`, or a review that began with one item would never show a second.
  return (now.value, items.length < 2) ? null : (
    <nav class="names" ref={box} onScroll={whole}>{items.map((it, i) => { const best = pick(i); return (
      <button data-tab={it.name} data-room={titleOf(it)} data-sent={sent(i)} aria-label={`${titleOf(it)} ${best === undefined ? '' : nameOf(best)}`} aria-current={i === at.value} {...i === at.value - 1 ? keyed('Q', say.before) : i === at.value + 1 && keyed('W', say.after)} onClick={() => go(i)}>
        <span><Shape of={it.icon} />{titleOf(it)}</span><b>{best !== undefined && !unsent[i]!.value.some(hidden) ? <Tick /> : unsent[i]!.value.length > 0 && <Sign line={inked(i).length > 0} />}</b>
      </button>
    ); })}</nav>
  );
}
/** The other view, as a picture of it: two frames or one. */
const View = ({ i }: { i: number }) => { const pair = view(i) === 'pair', does = pair ? say.one : say.two; return swaps(i) ? <button class="tool" data-view aria-label={does} {...keyed('F', does)} onClick={() => swap(i)}><Icon d={pair ? 'M3 6h18v12H3z' : 'M2 6h8v12H2zM14 6h8v12h-8z'} /></button> : null; };
/** Opens the field for feedback on this page itself. */
export const Feedback = () => wanted ? <button class="tool" data-feedback popovertarget="ask" aria-label={say.tool} {...keyed('G', say.tool)}><Icon d={told.value === 'sent' ? 'M20 6 9 17l-5-5' : 'M4 3h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6l-4 3V5a2 2 0 0 1 2-2ZM12 7v4M12 15h.01'} /></button> : null;
/** It stays in the page, so it keeps the words and a phone opens its keyboard at once. */
export function Ask() {
  const field = useRef<HTMLTextAreaElement>(null);
  return <form class="ask pop" id="ask" popover="auto" onBeforeToggle={toggled} onSubmit={e => { e.preventDefault(); void tell(field.current!); }}>
    <textarea ref={field} autofocus rows={1} placeholder={say.better} enterkeyhint="send" onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!e.repeat) void tell(e.currentTarget); } }} />
    {told.value === 'failed' && <p role="alert">{say.failed}</p>}
    <button aria-label={say.send}><Key><Icon turn={-90} /></Key></button>
  </form>;
}
/** The line over a page, on a phone in the bar. */
export const Head = ({ i }: { i: number }) => <div class="head"><Names /><View i={i} /><Feedback /></div>;
/** Where the chosen key was, so the next one slides from there. */
let slab = { i: -1, x: 0, y: 0 };
/** One button for each version. What shows is in ink. */
export function Rows({ i, ns = kinds(items[i]!) }: { i: number; ns?: number[] }) {
  const it = items[i]!, box = useRef<HTMLDivElement>(null), best = pick(i);
  useLayoutEffect(() => {
    const key = box.current!.querySelector('[aria-pressed=true] .key'), r = key?.getBoundingClientRect(); if (!r) return;
    const was = slab; slab = { i, x: r.x, y: r.y + scrollY };
    if (was.i !== i || still()) return;
    key!.animate({ transform: [`translate(${was.x - slab.x}px, ${was.y - slab.y}px) skewX(-26deg)`, 'skewX(-26deg)'] }, { duration: 180, easing: 'cubic-bezier(.23, 1, .32, 1)', pseudoElement: '::before' });
  }, [best]);
  return (
    <div ref={box} class="rows">{ns.map(n => {
      const waits = unsent[i]!.value.filter(m => m.version === versions[n] && (n === shown(i) ? hidden(m) : m.text || m.strokes.length));
      return (
        <button data-pick={n} aria-current={n === seen(i)} aria-pressed={n === best} data-shows={best === undefined && n === shown(i)} aria-description={n === it.best ? say.best : undefined} {...keyed(n, n === it.best ? say.best : say.choose)} onClick={() => press(i, n)}>
          <Key><Shape of={it.cells[n]?.icon} />{nameOf(n)}{waits.length > 0 && <Sign line={waits.some(m => m.strokes.length)} />}</Key>
        </button>
      );
    })}</div>
  );
}

const PEN = 'M20 7.5 16.5 4 5 15.5 4 20l4.5-1ZM14 6.5l3.5 3.5', UNDO = 'M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3', TURN = { send: -90, idle: null, next: 0 };
/** The lines of a mark that have a place on its version now. */
const lying = (m: Mark) => laid(m.strokes, m.size, cellOf(m));
/** What the agent gets, from the very marks that are sent: the cut-out, and once pressed all of it. The field above it has the words of this one. */
const Gets = ({ m: mine, all }: { m: Mark; all: boolean }) => <button type="button" class="gets" data-gets aria-expanded={all} data-tip={say.gets} onClick={() => { opened.value = !all; }}>{(all ? waiting.value : [mine]).map(m => {
  const i = items.findIndex(it => it.name === m.item), n = versions.indexOf(m.version), lines = lying(m), [W, H] = cellOf(m)?.size ?? [1, 1];
  return <span key={m.id}>
    {lines.length > 0 && all && <Picture i={i} n={n} view={{ part: [0, 0, W, H], width: Math.min(270, 200 * W / H) }} still mark={m} />}
    {lines.length > 0 && <Picture i={i} n={n} view={cut(m, lines, all ? 126 : 90, all ? 152 : 56)} still mark={m} />}
    {(all || !lines.length) && <span>{placeOf(m.item, m.version)}{all && m.picks && <><br />{say.choice}: {m.picks.map(p => nameOf(versions.indexOf(p)))}</>}{all && m.quote && <q>{m.quote}</q>}{m !== mine && m.text && <div class="said">{m.text}</div>}</span>}
  </span>;
})}</button>;
/** One input, one key. While you write about a drawing the input stands beside it with send; on a phone it stays above the keyboard. */
export function Bar({ i }: { i: number }) {
  const does = todo.value, turn = TURN[does], label = does === 'next' ? say.next : say.send, m = drawn.value;
  // The drawing is gone or another version shows: the hand is back on the keys.
  useLayoutEffect(() => m && (() => { field()?.blur(); writing.value = opened.value = false; }), [!m]);
  // After every part of the page has its new place.
  useLayoutEffect(() => queueMicrotask(beside));
  return (
    <form class="bar" onSubmit={e => { e.preventDefault(); act(); field()?.blur(); }}>
      {failed() && <p role="alert">{say.failed}</p>}
      {pictured(items[i]!) && <button type="button" data-pencil aria-label={say.draw} aria-pressed={pencil.value} {...keyed('D', say.draw)} onClick={() => { pencil.value = !pencil.value; }}><Key><Icon d={PEN} /></Key></button>}
      <div class="room"><div class={m && !phone() ? 'note beside pop' : 'note'} data-on={shown(i)} onFocusIn={e => { if (e.target === field()) writing.value = true; }} onFocusOut={e => { if (document.hasFocus() && !e.currentTarget.contains(e.relatedTarget as Node)) writing.value = opened.value = false; }}>
      <textarea data-input rows={1} placeholder={say.note + (pictured(items[i]!) ? say.on + nameOf(shown(i)) : '')} enterkeyhint="send" autocomplete="off" spellcheck={false} {...keyed('T', say.note)} value={note(i)?.text ?? ''} onInput={e => write(i, e.currentTarget.value)}
        onBlur={() => { if (document.hasFocus() && !note(i)?.text.trim()) quote(i); }} />
      {m && <Gets m={m} all={opened.value} />}
      {(!m || phone()) && done(i).length > 0 && <button type="button" class="tool" data-undo aria-label={say.undo} {...keyed('Z', say.undo)} onClick={() => erase(i)}><Icon d={UNDO} /></button>}
      <button data-send data-do={does} aria-disabled={does === 'idle'} aria-label={label} {...keyed(m ? 'Enter' : 'S', label)}><Key>{turn !== null && <Icon turn={turn} />}</Key></button>
      </div></div>
    </form>
  );
}

/** The cut-out the agent gets, as large as w by h allows. */
const cut = (m: Mark, lines: Point[][], w: number, h: number): Part => {
  const part = around(lines, cellOf(m)!.size!);
  return { part, width: Math.min(w, h * part[2] / part[3]) };
};
/** Whether an agent works on it: three dots, or a clock while none is there. */
const State = ({ of }: { of: 'has' | 'kept' }) => <p data-state={of}><Icon d={of === 'has' ? 'M5 12h.01M12 12h.01M19 12h.01' : 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2'} />{say[of]}</p>;
/** Puts a paragraph or a note in the field: at once for a phone's keyboard, and again when it is lit. */
const edit = (i: number, to: number | Note) => { writing.value = true; quote(i, to); toField(); requestAnimationFrame(() => { if (writing.value) toField(); }); };
/** What you wrote and drew, the newest first. A pick needs no answer and shows only while no agent has it, and only the last answer about a thing stands; every drawing is a thing of its own. */
export function Notes({ i, list }: { i: number; list?: Mark[] }) {
  const all = list ?? unquoted(i), own = list ? [] : loose(i), said = all.filter((m, k) => m.text || m.strokes.length || m.state === 'kept' && k === all.length - 1).reverse(), last = said.find(m => m.reply && !m.strokes.length);
  if (!said.length && !own.length) return null;
  return (
    <ul class="notes">{own.map(x => <li key={x.id} data-note><button class="mine" onClick={() => edit(i, x)}>{x.text}</button></li>)}{said.map(m => {
      const n = versions.indexOf(m.version), lines = lying(m), drawn = lines.length > 0;
      return (
        <li key={m.id} data-note onClick={() => { if (drawn) enlarge(n, m); }}>
          {drawn && <button class="crop" aria-label={say.show}><Picture i={i} n={n} view={cut(m, lines, 60, 48)} still mark={m} /></button>}{!drawn && !m.text && m.strokes.length > 0 && <Sign line />}
          <div>{m.text && <p class="mine">{m.text}</p>}{(m.strokes.length || m === last) && m.reply && <p data-reply>{m.reply}</p>}{m.state && <State of={m.state} />}</div>
        </li>
      );
    })}</ul>
  );
}

/** Notes of yours that stand nowhere, except the one in the field. */
const loose = (i: number) => { const { notes, on } = drafts[i]!.value, at = [...places(i).values()]; return notes.filter(x => x.text.trim() && x.id !== on && !at.includes(x)); };
/** What was sent about no paragraph on the screen. */
const unquoted = (i: number) => pictured(items[i]!) ? notes[i]!.value : notes[i]!.value.filter(m => !paragraphs(i).some(runs => about(m.quote, runs)));

/** How Markdown writes a heading. The page shows its words, what is sent keeps the original. */
const HEAD = /^#{1,6}\s*/;
/** The space after a changed word is not part of the change. */
const Runs = ({ runs }: { runs: Run[] }) => runs.map(([op, all], k) => {
  const words = k ? all : all.replace(HEAD, ''), start = words.match(/^\s*/)![0], end = words.match(/\s*$/)![0];
  if (!op) return words;
  if (op < 0) return <><del>{words.trimEnd()}</del>{runs[k + 1]?.[0] ? ' ' : end}</>;
  return <>{start}<ins>{words.trim()}</ins>{end}</>;
});
/**
 * A text and its other wording: on the laptop beside each change in a margin with the choice at its top, on the phone struck inside the text.
 * The old version is only the old text. Both keep their room, so a pick moves nothing.
 */
export function Text({ i, n }: { i: number; n: number }) {
  const { on } = drafts[i]!.value, at = places(i), all = paragraphs(i), margin = !phone(), changed = all.flatMap((runs, k) => runs.some(r => r[0]) ? [k] : []);
  const page = (runs: Run[], n: number) => !margin && n ? runs : side(runs, n);
  return (
    <article class={margin ? 'text margin' : 'text'} data-told={[...at.values()].some(x => x.id === on)} data-old={!n}>
      {all.map((runs, k) => {
        const words = plain(side(runs, n)), head = /^#+ /.test(words);
        return (
          <div class={head ? 'title' : /^([•–-]|\* )/.test(words) ? 'point' : ''} style={{ gridArea: `${k + 1} / 1` }}>
            {words && <p data-para {...head && { role: 'heading', 'aria-level': HEAD.exec(words)![0].trim().length }} aria-current={at.get(k)?.id === on} data-noted={!!at.get(k)?.text} onPointerDown={e => { if (!e.button) hold.old(); }} onPointerCancel={hold.end} onPointerUp={hold.end}
              onClick={() => { if (hold.took()) return; edit(i, k); }}>
              <span><Runs runs={page(runs, n)} /></span>{changed.includes(k) && <span class="off"><Runs runs={page(runs, n ? 0 : 1)} /></span>}
            </p>}
            <Notes i={i} list={notes[i]!.value.filter(m => about(m.quote, runs))} />
          </div>
        );
      })}
      {margin && [...new Set([0, ...changed])].map((k, j, spots) => <aside style={{ gridArea: `${k + 1} / 2 / ${(spots[j + 1] ?? all.length) + 1}` }}>
        {!k && <Rows i={i} />}
        {changed.includes(k) && <p class={n ? '' : 'off'}><del>{side(all[k]!, 0).filter(r => r[0] && r[1].trim()).map(r => r[1].trim()).join(' … ').replace(HEAD, '')}</del></p>}
      </aside>)}
    </article>
  );
}
