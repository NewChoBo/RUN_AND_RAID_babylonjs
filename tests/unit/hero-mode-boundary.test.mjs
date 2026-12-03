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
      const relative = file.replaceAll('\\', '/');
      const url = new URL(relative, folder);
      const imports = readFileSync(url, 'utf8').matchAll(
        /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g,
      );
      for (const [, specifier] of imports) {
        const path = specifier.startsWith('.') ? new URL(specifier, url).pathname : specifier;
        if (root !== 'presentation/' || !relative.startsWith('raid/'))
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

test('game logic and screens use renderer contracts for static and dynamic imports', () => {
  const source = new URL('../../src/', import.meta.url);
  for (const root of [
    'game/',
    'shared/',
    'content/',
    'app/',
    'features/',
    'presentation/',
    'ui/',
  ]) {
    const folder = new URL(root, source);
    for (const file of readdirSync(folder, { recursive: true })) {
      if (!/\.(?:[cm]?[jt]sx?|svelte)$/.test(file)) continue;
      const url = new URL(file.replaceAll('\\', '/'), folder);
      for (const [, specifier] of readFileSync(url, 'utf8').matchAll(
        /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g,
      )) {
        const path = specifier.startsWith('.') ? new URL(specifier, url).pathname : specifier;
        assert.doesNotMatch(
          path,
          /(?:^@babylonjs\/|^three(?:\/|$)|\/platform\/browser\/(?:babylon|three)\/)/,
          `${root}${file} imports ${specifier}`,
        );
      }
    }
  }
});
