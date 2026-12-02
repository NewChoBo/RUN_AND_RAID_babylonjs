import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

test('hero rules, character catalogs and shared actor presentation do not import raid modules', () => {
  const source = new URL('../../src/', import.meta.url);
  const sharedRoots = [
    'game/heroes/',
    'content/characters/',
    'presentation/',
    'platform/browser/babylon/actors/',
  ];
  for (const root of sharedRoots) {
    const folder = new URL(root, source);
    for (const file of readdirSync(folder, { recursive: true })) {
      if (!file.endsWith('.ts')) continue;
      const url = new URL(file.replaceAll('\\', '/'), folder);
      const imports = readFileSync(url, 'utf8').matchAll(
        /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g,
      );
      for (const [, specifier] of imports) {
        const path = specifier.startsWith('.') ? new URL(specifier, url).pathname : specifier;
        assert.ok(!/(?:\/|^)raid\//.test(path), `${root}${file} imports ${specifier}`);
        if (root === 'presentation/')
          assert.ok(
            !/(?:^@babylonjs\/|^three(?:\/|$)|\/platform\/)/.test(path),
            `${root}${file} imports ${specifier}`,
          );
      }
    }
  }
});
