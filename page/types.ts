// What the server and the page tell each other. Types alone, so either side checks them with its own library.
export type Size = [width: number, height: number];
/** Words of a text that stayed (0), went (-1) or came (1) since the old one. */
export type Run = [op: -1 | 0 | 1, words: string];
/** One version of an item: `image` a picture's name, `html` what the agent wrote, `text` its paragraphs. `icon` holds the shapes of its sign, `same` says it has no file. */
export type Cell = { image?: string; html?: string; icon?: string; size?: Size; text?: Run[][]; same: boolean };
/** `pair`: old and new beside each other. `flip`: one version, as large as the room allows, switched in place. */
export type View = 'pair' | 'flip';
/** `name` is its key in review.json, `title` what the page calls it instead, `best` the version the agent suggests, `view` how it wants the item seen, `small` the size of its own versions on a phone. */
export type Item = { name: string; title?: string; icon?: string; best?: number; small?: Size; view?: View; cells: Cell[] };
/** window.DATA. The first version is the old one. `at` names this state of the folder, `frame` stands before every version the agent wrote. */
export type Data = { versions: string[]; items: Item[]; at: string; frame: string };

export type Point = [x: number, y: number];
/** What a person sent. `size` is that of the version the lines lie on, since it may change and a phone shows an own one smaller. The server adds `reply` and `state`: whether an agent has it or it is kept for the next. */
export type Mark = { id: string; item: string; version: string; text: string; quote: string | null; picks: string[] | null; strokes: Point[][]; size?: Size | undefined; theme?: string; reply?: string | null; state?: 'has' | 'kept' | null };
/** What the page draws of a mark, as data: URLs: the whole version and the part around the lines. */
export type Pictures = { picture?: string; cutout?: string };
