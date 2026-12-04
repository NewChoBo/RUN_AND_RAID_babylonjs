import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * Code every mode uses must not read one mode, and a mode must not read another. Each number is
 * how many modules a folder still imports across that line; it may only go down.
 * docs/architecture/SHARED.md
 */
const modes = ['raid', 'survivors'];
const layers = ['game', 'content', 'presentation', 'features'];

/** Folders every mode uses, and the mode modules each still imports. */
const shared = {
  'game/combat': { raid: 2 },
  'game/heroes': {},
  'game/pawn': {},
  'game/session': {},
  'content/characters': {},
  'content/combat': {},
  'presentation/actors': {},
  'presentation/combat': {},
  'presentation/rendering': {},
  'features/combat': {},
  'features/settings': { raid: 1 },
  ui: {},
  shared: {},
  'platform/browser/device': { raid: 1 },
};

/** Mode modules each mode still imports from another mode. */
const crossMode = {
  raid: {},
  survivors: { raid: 3 },
};

const source = new URL('../../src/', import.meta.url);
const aliases = { '#game/': 'game/', '#content/': 'content/', '#presentation/': 'presentation/' };
const importSpecifier = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g;
const modePath = new RegExp(`^(?:${layers.join('|')})/(${modes.join('|')})/`);

/** The mode modules the files under `folder` import, by mode. */
function modeImports(folder) {
  const found = Object.fromEntries(modes.map((mode) => [mode, new Set()]));
  const root = new URL(folder + '/', source);
  if (!existsSync(root)) return found;
  for (const file of readdirSync(root, { recursive: true })) {
    if (!/\.(?:ts|svelte)$/.test(file)) continue;
    const url = new URL(file.replaceAll('\\', '/'), root);
    for (const [, specifier] of readFileSync(url, 'utf8').matchAll(importSpecifier)) {
      const alias = Object.keys(aliases).find((prefix) => specifier.startsWith(prefix));
      const path = alias
        ? aliases[alias] + specifier.slice(alias.length)
        : specifier.startsWith('.')
          ? new URL(specifier, url).pathname.slice(source.pathname.length)
          : '';
      const mode = path.match(modePath)?.[1];
      if (mode) found[mode].add(`${folder}/${file.replaceAll('\\', '/')} -> ${path}`);
    }
  }
  return found;
}

function compare(name, found, budget, advice) {
  for (const mode of modes) {
    const allowed = budget[mode] ?? 0;
    const imports = [...found[mode]];
    assert.ok(
      imports.length <= allowed,
      `${name} imports ${imports.length} ${mode} modules, over its budget of ${allowed}. ${advice}\n` +
        imports.join('\n'),
    );
    assert.equal(
      imports.length,
      allowed,
      `${name} now imports ${imports.length} ${mode} modules. Lower its budget from ${allowed} to keep the gain.`,
    );
  }
}

for (const [folder, budget] of Object.entries(shared)) {
  test(`${folder} imports no more mode modules than its budget`, () => {
    compare(
      folder,
      modeImports(folder),
      budget,
      'Move what every mode needs out of the mode folder, or have the mode pass it in.',
    );
  });
}

for (const mode of modes) {
  test(`the ${mode} mode imports no more of another mode than its budget`, () => {
    const found = Object.fromEntries(modes.map((other) => [other, new Set()]));
    for (const layer of layers)
      for (const [other, imports] of Object.entries(modeImports(`${layer}/${mode}`)))
        if (other !== mode) for (const line of imports) found[other].add(line);
    compare(mode, found, crossMode[mode], 'Move what both modes need into a shared folder.');
  });
}

test('every folder of a game layer is listed as shared or as a mode', () => {
  const unlisted = { features: ['launch', 'lobby', 'shop'], content: ['locales'] };
  for (const layer of layers)
    for (const entry of readdirSync(new URL(layer + '/', source), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      assert.ok(
        modes.includes(entry.name) ||
          `${layer}/${entry.name}` in shared ||
          unlisted[layer]?.includes(entry.name),
        `src/${layer}/${entry.name} is new. List it in ${import.meta.url.split('/').pop()} as shared or as a mode.`,
      );
    }
});
