import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { effectCatalog } from '#content/effects/effects.ts';
import { checkCatalog } from '@run-and-raid/fx/check.ts';
import { effectKinds } from '@run-and-raid/fx/catalog.ts';
import { HERO_IDS } from '../../src/game/heroes/hero-id.ts';

/** The mode names of tests/unit/architecture/mode-boundary.test.mjs. */
function modeNames() {
  const boundary = readFileSync(
    new URL('../unit/architecture/mode-boundary.test.mjs', import.meta.url),
    'utf8',
  );
  const list = boundary.match(/const modes = \[([^\]]*)\]/)?.[1];
  assert.ok(list, 'mode-boundary.test.mjs lists its modes as `const modes = [...]`');
  return [...list.matchAll(/'([^']+)'/g)].map(([, name]) => name);
}

/** Every effect id the game's code names in a string, outside the catalog that defines them. */
function referencedIds() {
  const source = new URL('../../src/', import.meta.url);
  const id = new RegExp(`['"\`]((?:${effectKinds.join('|')})/[a-z0-9-]+)['"\`]`, 'g');
  const ids = new Set();
  for (const file of readdirSync(source, { recursive: true })) {
    const path = file.replaceAll('\\', '/');
    if (!/\.(?:ts|svelte)$/.test(path) || path.startsWith('content/effects/')) continue;
    for (const [, found] of readFileSync(new URL(path, source), 'utf8').matchAll(id))
      ids.add(found);
  }
  return [...ids];
}

test('the effect catalog is sound, plays every id the game names and names no hero or mode', () => {
  const forbidden = [...HERO_IDS, ...modeNames()];
  assert.ok(forbidden.includes('raid') && forbidden.includes('hammer'));
  // The FX lab offers every element and recipe; the rest of the game names ids in strings.
  const lab = [...effectCatalog.elements, ...effectCatalog.recipes].map(({ id }) => id);
  assert.deepEqual(
    checkCatalog(effectCatalog, { referenced: [...lab, ...referencedIds()], forbidden }),
    [],
  );
});
