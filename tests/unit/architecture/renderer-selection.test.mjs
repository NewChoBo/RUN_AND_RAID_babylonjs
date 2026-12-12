import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * Every mode draws the same contract frames, so a renderer whose driver draws the contract draws
 * every mode. A mode states what its stage needs and opens it on the driver the one shared
 * renderer list (`platform/browser/rendering/battle-renderer.ts`) picks; it never names a
 * renderer. docs/architecture/ENGINE.md#드라이버
 */
const source = new URL('../../../src/', import.meta.url);
const importSpecifier = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g;
const rendererId = /['"`](?:babylon|babylon-lite|unity|unreal)['"`]/;
const registry = 'platform/browser/rendering/battle-renderer.ts';
const engineDefinitions = ['babylon', 'babylon-lite', 'unity', 'unreal'].map(
  (engine) => `platform/browser/${engine}/battle-engine.ts`,
);

const files = new Map();
for (const file of readdirSync(source, { recursive: true })) {
  const path = file.replaceAll('\\', '/');
  if (!/\.(?:ts|svelte)$/.test(path)) continue;
  files.set(path, readFileSync(new URL(path, source), 'utf8'));
}

/** The files under `src` a file imports, statically or on demand. */
function imports(path) {
  const found = [];
  for (const [, specifier] of files.get(path).matchAll(importSpecifier)) {
    if (!specifier.startsWith('.')) continue;
    found.push(new URL(specifier, new URL(path, source)).pathname.slice(source.pathname.length));
  }
  return found;
}

/** Files that open a stage, and the hosts that pick the renderer for them. */
const openers = [...files.keys()].filter((path) => /\bopenStage\(/.test(files.get(path)));
const choosesRenderer = (path) =>
  /\bcreateFieldRenderHost\(|\bstageRenderer\(/.test(files.get(path)) &&
  imports(path).some((target) => target === registry || target.endsWith('/field-render-host.ts'));
const hosts = [...files.keys()].filter(
  (path) => openers.includes(path) || (choosesRenderer(path) && path !== registry),
);

test('modes open their stages only through the shared renderer list', () => {
  assert.ok(openers.length >= 3, `found the stage openers: ${openers.join(', ')}`);
  for (const opener of openers) {
    const reached = [opener, ...[...files.keys()].filter((path) => imports(path).includes(opener))];
    assert.ok(
      reached.some(choosesRenderer),
      `${opener} opens a stage that no host picks a renderer for through the shared list`,
    );
  }
  const host = 'platform/browser/rendering/field-render-host.ts';
  assert.match(files.get(host), /\bstageRenderers\(/);
  assert.ok(imports(host).includes(registry));
});

test('only the shared renderer list knows the engines', () => {
  for (const [path] of files)
    if (path !== registry)
      for (const target of imports(path))
        assert.ok(
          !engineDefinitions.includes(target),
          `${path} imports ${target}. Ask battle-renderer.ts instead.`,
        );
});

test('mode code, presentation and mode hosts never name a renderer', () => {
  const named = [...files.keys()].filter(
    (path) =>
      (path.startsWith('features/') || path.startsWith('presentation/') || hosts.includes(path)) &&
      rendererId.test(files.get(path)),
  );
  assert.deepEqual(named, [], 'state what the stage needs; the renderer list picks the renderer');
});
