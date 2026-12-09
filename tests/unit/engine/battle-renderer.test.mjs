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
  assert.equal(raidEngine('three').renderer, 'three');
  assert.notEqual(raidEngine('three').openRaidStage, babylon.openRaidStage);
  assert.deepEqual(raidEngine('unity'), babylon);
  assert.equal(typeof practiceEngine('unity').createView, 'function');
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

  assert.deepEqual(await practiceRenderers('longshot', 'slime'), ['babylon', 'three']);
  assert.deepEqual(await practiceRenderers('hammer', 'training'), ['babylon', 'three']);
  assert.equal(fetch.mock.callCount(), 0);
  assert.deepEqual(await practiceRenderers('hammer', 'slime'), ['babylon', 'three', 'unity']);
  assert.deepEqual(fetch.mock.calls[0].arguments, [
    'https://example.invalid/game/unity/survival/Build/Web.loader.js',
    { method: 'HEAD' },
  ]);
});
