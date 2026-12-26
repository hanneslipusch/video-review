import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import lucide from '@iconify-json/lucide/icons.json';
import simpleIcons from '@iconify-json/simple-icons/icons.json';
import { ICONS } from './icons';
import { engines } from './package.json';

// Bun ignores engines, and an older Bun prints help and exits 0 for `bun --check`: https://bun.com/docs/runtime/semver
if (!Bun.semver.satisfies(Bun.version, engines.bun)) throw new Error(`Bun ${Bun.version} is too old; this repo needs ${engines.bun}. Run bun upgrade.`);

const player = await Bun.build({ entrypoints: ['./player.ts'], target: 'browser', minify: true, conditions: ['browser', 'production'], metafile: true });
if (!player.success) throw new AggregateError(player.logs, 'Player bundle failed.');
const assets: Record<string, string> = {
  'player.js': Buffer.from(await player.outputs[0]!.arrayBuffer()).toString('base64'),
  'skin.css': (await readFile(fileURLToPath(import.meta.resolve('@videojs/html/video/neutral-skin.css')))).toString('base64'),
};
const bundled = new Set(Object.keys(player.metafile!.inputs).flatMap(path => path.match(/node_modules\/((?:@[^/]+\/)?[^/]+)\//)?.[1] ?? []));
for (const name of [...bundled].sort()) assets[`${name.replace('@', '').replace('/', '-')}-LICENSE.txt`] = (await readFile(`node_modules/${name}/LICENSE`)).toString('base64');
// Iconify's package leaves out the license: https://github.com/lucide-icons/lucide/blob/main/LICENSE
assets['lucide-LICENSE.txt'] = (await readFile('lucide-LICENSE.txt')).toString('base64');
const drawings: Record<string, Record<string, { body: string } | undefined>> = { lucide: lucide.icons, 'simple-icons': simpleIcons.icons };
const icons = Object.fromEntries(Object.entries(ICONS).map(([name, [set, icon]]) => {
  const drawing = drawings[set]![icon];
  if (!drawing) throw new Error(`Icon ${name}: ${set} has no ${icon}.`);
  return [name, drawing.body];
}));
const template = await readFile('player.html', 'utf8');
// The page of `open`. BUILD names this source in what a person writes about the tool.
const build = Bun.hash((await Promise.all([...new Bun.Glob('page/*').scanSync()].sort().map(file => readFile(file, 'utf8')))).join('')).toString(16).slice(0, 7);
const ask = await Bun.build({ entrypoints: ['./page/app.tsx'], target: 'browser', format: 'iife', minify: true, conditions: ['browser', 'production'], define: { 'process.env.NODE_ENV': '"production"', 'window.__PREACT_SIGNALS_DEVTOOLS__': 'false', BUILD: `"${build}"` } });
if (!ask.success) throw new AggregateError(ask.logs, 'Page bundle failed.');
const index = await readFile('page/index.html', 'utf8'), style = await readFile('page/style.css', 'utf8'), font = (await readFile('page/geist.woff2')).toString('base64');
// What stands before a version the agent wrote. One line, so a fault in the agent's file is told with its own line.
const shell = (await readFile('page/shell.html', 'utf8')).replace('COLOURS', style.match(/--paper:[\s\S]*?--line:[^;]*;/)![0]).replace('FONT', `data:font/woff2;base64,${font}`).replace(/\s*\n\s*/g, ' ').trim();
const licenses = (await Promise.all([...['preact', '@preact/signals', '@preact/signals-core', 'acorn', 'diff'].map(name => [name, `node_modules/${name}/LICENSE`]), ['Lucide icons', 'lucide-LICENSE.txt'], ['Geist', 'geist-LICENSE.txt']]
  .map(async ([name, file]) => `${name}\n\n${await readFile(file!, 'utf8')}`))).join('\n\n');
const page = { index, script: await ask.outputs[0]!.text(), style, font, shell, licenses };
// Shapes only: the page gives them its own line.
const symbols = Object.fromEntries(Object.entries(lucide.icons).map(([name, { body }]) => [name, body.replace(/ (?:fill|stroke[\w-]*)="[^"]*"/g, '')]));
await writeFile('assets.generated.ts', `export const assets = ${JSON.stringify(assets)};\nexport const icons = ${JSON.stringify(icons)};\nexport const template = ${JSON.stringify(template)};\nexport const page = ${JSON.stringify(page)};\nexport const symbols: Record<string, string> = ${JSON.stringify(symbols)};\n`);
// Committed: Claude Code puts a plugin's bin/ on PATH, so the plugin needs no install step.
// https://code.claude.com/docs/en/plugins-reference.md
const cli = await Bun.build({ entrypoints: ['./cli.ts'], target: 'bun', minify: false });
if (!cli.success) throw new AggregateError(cli.logs, 'CLI bundle failed.');
await mkdir('bin', { recursive: true });
await writeFile('bin/video-review', await cli.outputs[0]!.text(), { mode: 0o755 });
