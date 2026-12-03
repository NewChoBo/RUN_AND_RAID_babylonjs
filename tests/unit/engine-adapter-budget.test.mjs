import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * Engine adapters should draw a scene description, not read the game. Each number is how many
 * imports an adapter still takes from a game layer; it may only go down.
 * docs/architecture/ENGINE-ROADMAP.md
 */
const budgets = {
  babylon: { game: 126, content: 49, presentation: 63 },
  three: { game: 21, content: 14, presentation: 32 },
  unity: { game: 2, content: 0, presentation: 6 },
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
