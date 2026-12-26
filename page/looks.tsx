import { createElement } from 'preact';
import { items, kinds, pictured, sizeOf } from './data';
import { BAR, fit, KEYS, names, NOTE, phone, room, rows, type Part } from './layout';
import { Notes, Rows, Text } from './parts';
import { Picture } from './picture';
import { seen } from './store';
import { showing, view } from './view';
import { say } from './words';

const EDGE = 16;
/** How wide the content is: pictures take the room, a text one column of 640 and its margin. */
export const wide = (i: number) => Math.min(room.value.w - 2 * EDGE, pictured(items[i]!) ? 1680 : phone() ? 576 : 1072);

/** A version without a picture keeps its place. */
const One = ({ i, n, at }: { i: number; n: number; at: Part }) => items[i]!.cells[n]?.size ? <Picture i={i} n={n} view={at} /> : <div class="gap" style={{ width: `${at.width}px`, aspectRatio: `${at.part[2]} / ${at.part[3]}` }}>{say.missing}</div>;

/** One text. On the laptop the other wording stands in the margin, on the phone inside the text. */
const Page = ({ i }: { i: number }) => <div class="stage"><Text i={i} n={seen(i)} /><Notes i={i} /></div>;

/** One version, as large as the room allows, the others in the same place. Its buttons stand under it, on a phone at the thumb. */
function Flip({ i }: { i: number }) {
  const small = phone(), at = fit(items[i]!, wide(i), Math.max(198, room.value.h - BAR - names() - (small ? NOTE + 12 : 16) - KEYS));
  return <div class="stage flip"><One i={i} n={seen(i)} at={at} />{!small && <Rows i={i} />}<Notes i={i} /></div>;
}

/** Old and new beside each other, on a phone wide ones on top of each other. Each choice is under its picture, beside tall pages in a column of their own. */
function Pair({ i }: { i: number }) {
  const it = items[i]!, w = wide(i), small = phone(), [W, H] = sizeOf(it), [first, ...others] = kinds(it) as [number, ...number[]], gap = small ? 8 : 16;
  const tall = !small && H > W && w > 860, stacked = small && W > H, column = Math.min(420, w * .3), side = tall ? (w - column) / 2 - gap : stacked ? w : (w - gap) / 2, free = room.value.h - names() - BAR - 12;
  const at = fit(it, side, Math.max(260, tall ? free : stacked ? (free - NOTE) / 2 - KEYS : free - NOTE - rows(it, others, side))), notes = <Notes i={i} />;
  const [left, right] = showing(i).map(n => <One i={i} n={n} at={at} />);
  return <div class="stage">
    {tall ? <div class="pair" style={{ gridTemplate: `auto / max-content max-content minmax(0, ${column}px)` }}>{left}{right}<div class="column"><Rows i={i} />{notes}</div></div>
      : <div class={stacked ? 'pair stacked' : 'pair'}>{left}<Rows i={i} ns={[first]} />{right}<Rows i={i} ns={others} /></div>}
    {!tall && notes}
  </div>;
}

export const Item = ({ i }: { i: number }) => { const Look = !pictured(items[i]!) ? Page : view(i) === 'flip' ? Flip : Pair; return <Look i={i} />; };
/** On a phone the buttons stand at the thumb, unless each is under its picture. */
export const Letters = ({ i }: { i: number }) => view(i) === 'pair' ? null : <div class="letters"><Rows i={i} /></div>;
