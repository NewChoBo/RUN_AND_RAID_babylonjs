import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * Engine adapters should draw a scene description, not read the game. Each number is how many
 * imports an adapter still takes from a game layer; it may only go down.
 * docs/architecture/ENGINE-ROADMAP.md
 */
/**
 * A stage driver draws `StageSpec` and `Frame` and nothing else: it takes no import from a game
 * layer. What still reads the match is registered with the driver as a custom draw from outside.
 */
const drivers = ['three/driver', 'babylon/driver'];

const budgets = {
  babylon: { game: 122, content: 46, presentation: 60 },
  three: { game: 17, content: 10, presentation: 27 },
  unity: { game: 0, content: 0, presentation: 2 },
};

const source = new URL('../../src/', import.meta.url);
const importSpecifier = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g;

function measure(adapter) {
  const folder = new URL(`platform/browser/${adapter}/`, source);
  const counts = { game: 0, content: 0, presentation: 0 };
  let files = 0;
  let lines = 0;
  for (const file of readdirSync(folder, { recursive: true })) {
    if (!file.endsWith('.ts')) continue;
    const url = new URL(file.replaceAll('\\', '/'), folder);
    const text = readFileSync(url, 'utf8');
    files++;
    lines += text.split('\n').length - 1;
    for (const [, specifier] of text.matchAll(importSpecifier)) {
      const path = specifier.startsWith('.')
        ? new URL(specifier, url).pathname.slice(source.pathname.length)
        : specifier.startsWith('#')
          ? specifier.slice(1)
          : '';
      const layer = path.split('/')[0];
      if (layer in counts) counts[layer]++;
    }
  }
  return { counts, files, lines };
}

for (const [adapter, budget] of Object.entries(budgets)) {
  test(`the ${adapter} adapter imports no more of the game than its budget`, (t) => {
    const { counts, files, lines } = measure(adapter);
    t.diagnostic(`${adapter}: ${files} files, ${lines} lines, ${JSON.stringify(counts)}`);
    for (const [layer, allowed] of Object.entries(budget)) {
      assert.ok(
        counts[layer] <= allowed,
        `${adapter} imports ${counts[layer]} modules from ${layer}, over its budget of ${allowed}. ` +
          'Move the game logic into src/presentation and pass the adapter plain scene data.',
      );
      assert.equal(
        counts[layer],
        allowed,
        `${adapter} now imports ${counts[layer]} modules from ${layer}. ` +
          `Lower its budget in ${import.meta.url.split('/').pop()} from ${allowed} to keep the gain.`,
      );
    }
  });
}

for (const driver of drivers) {
  test(`the ${driver} stage driver imports nothing from a game layer`, () => {
    assert.deepEqual(measure(driver).counts, { game: 0, content: 0, presentation: 0 });
  });
}
