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

test('only renderer adapters import their engine SDK', () => {
  const source = new URL('../../src/', import.meta.url);
  for (const file of readdirSync(source, { recursive: true })) {
    if (!/\.(?:[cm]?[jt]sx?|svelte)$/.test(file)) continue;
    const relative = file.replaceAll('\\', '/');
    const url = new URL(relative, source);
    const adapter = relative.match(/^platform\/browser\/(babylon|three)\//)?.[1];
    for (const [, specifier] of readFileSync(url, 'utf8').matchAll(
      /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"]([^'"]+)['"]/g,
    )) {
      const path = specifier.startsWith('.') ? new URL(specifier, url).pathname : specifier;
      const sdk = path.startsWith('@babylonjs/')
        ? 'babylon'
        : /^(?:@types\/)?three(?:\/|$)/.test(path)
          ? 'three'
          : undefined;
      if (sdk) assert.equal(adapter, sdk, `${relative} imports ${specifier}`);
      if (!adapter && !relative.startsWith('platform/browser/rendering/'))
        assert.doesNotMatch(
          path,
          /(?:^|\/)platform\/browser\/(?:babylon|three)\//,
          `${relative} imports ${specifier}`,
        );
    }
  }
});
