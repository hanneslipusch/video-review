import { items, versions } from './data';
import type { Item } from './types';

const german = navigator.language.startsWith('de');
document.documentElement.lang = german ? 'de' : 'en';
export const say = german
  ? { note: 'Notiz', on: ' zu ', failed: 'Nicht gesendet', missing: 'Nicht enthalten', send: 'Senden', next: 'Weiter', draw: 'Zeichnen', close: 'Schließen', show: 'Zeigen', gets: 'Das bekommt der Agent', choice: 'Wahl', version: 'Version', best: 'Vorschlag', undo: 'Zurück', choose: 'Wählen', one: 'Eine groß', two: 'Nebeneinander', before: 'Vorige Seite', after: 'Nächste Seite', space: 'Leertaste', tool: 'Feedback zum Tool', better: 'Was soll dieses Tool besser machen?', has: 'Ist beim Agenten', kept: 'Für später' }
  : { note: 'Note', on: ' on ', failed: 'Not sent', missing: 'Not included', send: 'Send', next: 'Next', draw: 'Draw', close: 'Close', show: 'Show', gets: 'What the agent gets', choice: 'Choice', version: 'version', best: 'Suggested', undo: 'Undo', choose: 'Choose', one: 'One large', two: 'Side by side', before: 'Previous page', after: 'Next page', space: 'Space', tool: 'Feedback on this tool', better: 'What should this tool do better?', has: 'Agent has it', kept: 'Kept for later' };
/** What is sent keeps the names of the data. */
export const titleOf = (item: Item) => item.title ?? item.name;
export const nameOf = (n: number) => german && !n ? 'Alt' : versions[n]!;
/** Where something was drawn or written, in words. */
export const placeOf = (item: string, version: string) => `${titleOf(items.find(i => i.name === item)!)}, ${version === versions[0] ? nameOf(0) : `${say.version} ${version}`}`;
