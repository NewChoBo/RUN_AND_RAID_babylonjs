import assert from 'node:assert/strict';
import test from 'node:test';
import {
  practiceEngine,
  practiceRenderers,
} from '../../../src/platform/browser/rendering/battle-renderer.ts';
import { raidEngine } from '../../../src/platform/browser/rendering/raid/raid-engine.ts';

test('raid selects a supported engine and falls back to Babylon for Unity', () => {
  const babylon = raidEngine('babylon');
  assert.equal(babylon.renderer, 'babylon');
  assert.equal(raidEngine('babylon-lite').renderer, 'babylon-lite');
  assert.notEqual(raidEngine('babylon-lite').openRaidStage, babylon.openRaidStage);
  assert.deepEqual(raidEngine('unity'), babylon);
  assert.equal(typeof practiceEngine('unity').driver, 'function');
});

test('Unity probes its build only for the supported survival encounter', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => ({ ok: true }));
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { baseURI: 'https://example.invalid/game/' },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
  });

  assert.deepEqual(await practiceRenderers('hammer', 'training'), ['babylon']);
  assert.equal(fetch.mock.callCount(), 0);
  // Every hero the slime field offers has its model in the build.
  assert.deepEqual(await practiceRenderers('hammer', 'slime'), ['babylon', 'unity']);
  assert.deepEqual(await practiceRenderers('longshot', 'slime'), ['babylon', 'unity']);
  assert.deepEqual(fetch.mock.calls[0].arguments, [
    'https://example.invalid/game/unity/survival/Build/Web.loader.js',
    { method: 'HEAD' },
  ]);
});

test('a network error while probing the Unity build is asked again, a missing build is not', async (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { baseURI: 'https://example.invalid/game/' },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
  });
  const answers = [() => Promise.reject(new TypeError('offline')), async () => ({ ok: false })];
  const fetch = t.mock.method(globalThis, 'fetch', () => answers.shift()());
  const { unityWebAvailable } =
    await import('../../../src/platform/browser/unity/unity-web.ts?probe');
  assert.equal(await unityWebAvailable(), false);
  assert.equal(await unityWebAvailable(), false);
  assert.equal(await unityWebAvailable(), false);
  // The offline answer was asked again; the missing build was kept.
  assert.equal(fetch.mock.callCount(), 2);
});
