import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * Code every mode uses must not read one mode, and a mode must not read another. A file belongs
 * to a mode when a folder on its path has the mode's name. Every other file is shared and belongs
 * to its area, such as `game/combat` or `platform/browser/rendering`. Each number is how many
 * mode modules an area still imports; it may only go down, and an area without a number has none.
 * docs/architecture/STRUCTURE.md
 */
const modes = ['raid', 'survivors'];

/** Mode modules a shared area still imports. */
const shared = {
  // The routes open each mode's screens themselves. A mode registry takes these away.
  app: { raid: 8, survivors: 1 },
  'content/locales': { raid: 2 },
  'features/lobby': { raid: 1 },
  'features/settings': { raid: 1 },
  'features/shop': { raid: 5 },
  // Each names its modes to register their custom draws, stages or views.
  'platform/browser/babylon': { raid: 1, survivors: 1 },
  'platform/browser/rendering': { raid: 1, survivors: 1 },
  'platform/browser/unity': { survivors: 1 },
  'platform/browser/device': { raid: 1 },
  'platform/photon': { raid: 1 },
};

/** Mode modules each mode still imports from another mode. */
const crossMode = {
  survivors: { raid: 1 },
};

/** Folders of a game layer that every mode uses, or that belong to the application. */
const sharedFolders = {
  game: [
    'combat',
    'heroes',
    'items',
    'monsters',
    'pawn',
    'progression',
    'session',
    'structures',
    'terrain',
    'vision',
    'waves',
  ],
  content: ['characters', 'combat', 'items', 'locales', 'monsters', 'terrain'],
  presentation: ['actors', 'combat', 'rendering', 'terrain', 'vision'],
  features: ['combat', 'launch', 'lobby', 'settings', 'shop'],
};

const source = new URL('../../../src/', import.meta.url);
const aliases = { '#game/': 'game/', '#content/': 'content/', '#presentation/': 'presentation/' };
const importSpecifier = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g;

const modeOf = (path) =>
  path
    .split('/')
    .slice(0, -1)
    .find((folder) => modes.includes(folder));
function areaOf(path) {
  const folders = path.split('/').slice(0, -1);
  const depth = folders[0] === 'platform' ? (folders[1] === 'browser' ? 3 : 2) : 2;
  return ['app', 'ui', 'shared'].includes(folders[0])
    ? folders[0]
    : folders.slice(0, depth).join('/');
}

/** Imports that cross the line, as `owner -> mode -> modules`. An owner is an area or a mode. */
const crossings = new Map();
for (const file of readdirSync(source, { recursive: true })) {
  const path = file.replaceAll('\\', '/');
  if (!/\.(?:ts|svelte)$/.test(path)) continue;
  const url = new URL(path, source);
  const owner = modeOf(path) ?? areaOf(path);
  for (const [, specifier] of readFileSync(url, 'utf8').matchAll(importSpecifier)) {
    const alias = Object.keys(aliases).find((prefix) => specifier.startsWith(prefix));
    const target = alias
      ? aliases[alias] + specifier.slice(alias.length)
      : specifier.startsWith('.')
        ? new URL(specifier, url).pathname.slice(source.pathname.length)
        : '';
    const mode = modeOf(target);
    if (!mode || mode === owner) continue;
    if (!crossings.has(owner)) crossings.set(owner, new Map());
    const found = crossings.get(owner);
    if (!found.has(mode)) found.set(mode, new Set());
    found.get(mode).add(target);
  }
}

function compare(owner, budget, advice) {
  for (const mode of modes) {
    const allowed = budget[mode] ?? 0;
    const modules = [...(crossings.get(owner)?.get(mode) ?? [])].sort();
    assert.ok(
      modules.length <= allowed,
      `${owner} imports ${modules.length} ${mode} modules, over its budget of ${allowed}. ${advice}\n` +
        modules.join('\n'),
    );
    assert.equal(
      modules.length,
      allowed,
      `${owner} now imports ${modules.length} ${mode} modules. Lower its budget from ${allowed} to keep the gain.`,
    );
  }
}

test('shared code imports no more mode modules than its budgets', (t) => {
  const areas = new Set([...Object.keys(shared), ...crossings.keys()]);
  for (const area of [...areas].sort()) {
    if (modes.includes(area)) continue;
    const found = crossings.get(area);
    if (found)
      t.diagnostic(`${area}: ${[...found].map(([mode, set]) => `${mode} ${set.size}`).join(', ')}`);
    compare(
      area,
      shared[area] ?? {},
      'Move what every mode needs out of the mode folder, or have the mode pass it in.',
    );
  }
});

test('a mode imports no more of another mode than its budget', () => {
  for (const mode of modes)
    compare(mode, crossMode[mode] ?? {}, 'Move what both modes need into a shared folder.');
});

test('every folder of a game layer is listed as shared or as a mode', () => {
  for (const [layer, folders] of Object.entries(sharedFolders))
    for (const entry of readdirSync(new URL(layer + '/', source), { withFileTypes: true }))
      if (entry.isDirectory())
        assert.ok(
          modes.includes(entry.name) || folders.includes(entry.name),
          `src/${layer}/${entry.name} is new. List it in ${import.meta.url.split('/').pop()} as shared or as a mode.`,
        );
});
