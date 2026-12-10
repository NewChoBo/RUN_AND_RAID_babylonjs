import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

test('the engine core imports only itself', () => {
  const folder = new URL('../../../packages/engine-core/src/', import.meta.url);
  for (const file of readdirSync(folder, { recursive: true })) {
    if (!file.endsWith('.ts')) continue;
    const url = new URL(file.replaceAll('\\', '/'), folder);
    for (const [, specifier] of readFileSync(url, 'utf8').matchAll(
      /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g,
    )) {
      assert.ok(
        specifier.startsWith('.') && new URL(specifier, url).pathname.startsWith(folder.pathname),
        `${file} imports ${specifier} outside engine-core`,
      );
    }
  }
});

test('renderer modules are imported only by their own adapter and the browser renderer boundary', () => {
  const source = new URL('../../../src/', import.meta.url);
  // An adapter is its folder here and its stage driver package.
  const adapterPath =
    /(?:^|\/)platform\/browser\/(babylon-lite|babylon|three|unity|unreal)\/|^@run-and-raid\/engine-driver-(babylon-lite|babylon|three|unity|unreal)(?:\/|$)/;
  const adapterOf = (path) => path.match(adapterPath)?.slice(1).find(Boolean);
  for (const file of readdirSync(source, { recursive: true })) {
    if (!/\.(?:[cm]?[jt]sx?|svelte)$/.test(file)) continue;
    const relative = file.replaceAll('\\', '/');
    const url = new URL(relative, source);
    const adapter = adapterOf(relative);
    for (const [, specifier] of readFileSync(url, 'utf8').matchAll(
      /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"]([^'"]+)['"]/g,
    )) {
      const path = specifier.startsWith('.') ? new URL(specifier, url).pathname : specifier;
      const sdk = path.startsWith('@babylonjs/lite')
        ? 'babylon-lite'
        : path.startsWith('@babylonjs/')
          ? 'babylon'
          : /^(?:@types\/)?three(?:\/|$)/.test(path)
            ? 'three'
            : undefined;
      if (sdk) assert.equal(adapter, sdk, `${relative} imports ${specifier}`);
      const target = adapterOf(path);
      if (target && !relative.startsWith('platform/browser/rendering/'))
        assert.equal(adapter, target, `${relative} imports ${specifier}`);
    }
  }
});
