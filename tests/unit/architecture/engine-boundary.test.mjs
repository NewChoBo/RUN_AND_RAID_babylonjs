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

test('the fx package imports only itself and the engine core', () => {
  const folder = new URL('../../../packages/fx/src/', import.meta.url);
  for (const file of readdirSync(folder, { recursive: true })) {
    if (!file.endsWith('.ts')) continue;
    const url = new URL(file.replaceAll('\\', '/'), folder);
    for (const [, specifier] of readFileSync(url, 'utf8').matchAll(
      /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g,
    )) {
      assert.ok(
        specifier.startsWith('@run-and-raid/engine-core/') ||
          (specifier.startsWith('.') &&
            new URL(specifier, url).pathname.startsWith(folder.pathname)),
        `${file} imports ${specifier}, outside fx and the engine core`,
      );
    }
  }
});

test('renderer modules are imported only by their own adapter and the browser renderer boundary', () => {
  const source = new URL('../../../src/', import.meta.url);
  // An adapter is its folder here and its stage driver package.
  const adapterPath =
    /(?:^|\/)platform\/browser\/(babylon-lite|babylon|unity|unreal)\/|^@run-and-raid\/engine-driver-(babylon-lite|babylon|unity|unreal)(?:\/|$)/;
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
          : undefined;
      if (sdk) assert.equal(adapter, sdk, `${relative} imports ${specifier}`);
      const target = adapterOf(path);
      if (target && !relative.startsWith('platform/browser/rendering/'))
        assert.equal(adapter, target, `${relative} imports ${specifier}`);
    }
  }
});

test('a driver lists its graphics without its SDK, so settings load without the engine', () => {
  const packages = new URL('../../../packages/', import.meta.url);
  const drivers = readdirSync(packages).filter((name) => name.startsWith('engine-driver-'));
  assert.ok(drivers.length > 0);
  for (const driver of drivers) {
    const url = new URL(`${driver}/src/graphics.ts`, packages);
    let source;
    try {
      source = readFileSync(url, 'utf8');
    } catch {
      continue;
    }
    for (const [, specifier] of source.matchAll(
      /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g,
    )) {
      assert.ok(
        specifier.startsWith('@run-and-raid/engine-core/'),
        `${driver}/src/graphics.ts imports ${specifier}`,
      );
    }
  }
});
