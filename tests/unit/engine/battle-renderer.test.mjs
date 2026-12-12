import assert from 'node:assert/strict';
import test from 'node:test';
import {
  fallbackRenderer,
  stageRenderer,
  stageRenderers,
} from '../../../src/platform/browser/rendering/battle-renderer.ts';
import {
  bakedAssetKey,
  NO_STAGE_REQUIREMENTS,
  stageRequirements,
} from '@run-and-raid/engine-core/runtime/stage-requirements.ts';
import { raidStageSpec } from '#presentation/raid/raid-scene.ts';

// Model addresses carry a build revision. A test has none.
Object.defineProperty(globalThis, '__MODEL_VERSIONS__', { configurable: true, value: {} });

/** A page at a game address whose requests `answer` serves. */
function page(t, answer) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { baseURI: 'https://example.invalid/game/' },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
  });
  return t.mock.method(globalThis, 'fetch', async (url, init) => answer(String(url), init));
}

test('a stage asks for the files of its models and grounds once, whether it plays clips and carries parts', () => {
  const ground = (url) => ({
    kind: 'ground',
    id: url,
    size: 10,
    y: 0,
    subdivisions: 1,
    texture: { url, asset: 'ground', repeat: 1 },
    receiveShadows: true,
  });
  const spec = {
    models: [
      { id: 'hero', url: './assets/hero.glb', asset: 'hero', scale: 1 },
      { id: 'copy', url: './assets/hero.glb', asset: 'hero', scale: 2 },
      { id: 'rock', url: './assets/rock.glb', asset: 'rock', scale: 1, takes: [] },
    ],
    statics: [ground('./assets/ground.webp'), { ...ground(''), texture: undefined }],
  };
  assert.deepEqual(stageRequirements(spec), {
    files: [
      { url: './assets/hero.glb', asset: 'hero' },
      { url: './assets/rock.glb', asset: 'rock' },
      { url: './assets/ground.webp', asset: 'ground' },
    ],
    poseLayers: true,
    modelParts: false,
  });
  assert.equal(stageRequirements({ ...spec, models: spec.models.slice(2) }).poseLayers, false);
  const carried = { ...spec.models[0], paints: [{ mesh: 'Cape', color: '#ff0000', glow: 0 }] };
  assert.equal(stageRequirements({ ...spec, models: [carried] }).modelParts, true);
});

test('a bake keeps a file under its path below public, and nothing from elsewhere', () => {
  assert.equal(
    bakedAssetKey('./assets/raid/arena/raid-banks.glb?v=0123456789ab'),
    'assets/raid/arena/raid-banks.glb',
  );
  assert.equal(
    bakedAssetKey('https://example.invalid/game/assets/monsters/green-blob.glb#x'),
    'assets/monsters/green-blob.glb',
  );
  assert.equal(bakedAssetKey('./player-assets/playable/hammer-0123456789abcdef.glb'), undefined);
  assert.equal(bakedAssetKey('blob:https://example.invalid/0f1e'), undefined);
});

test('every mode is offered the renderers that can draw its stage, Unity by the files of its build', async (t) => {
  const fetch = page(t, (url) => {
    if (url.endsWith('/Build/Web.loader.js')) return { ok: true };
    if (url.endsWith('/StreamingAssets/stage-assets.json'))
      return { ok: true, json: async () => ({ files: ['assets/monsters/green-blob.glb'] }) };
    return { ok: false };
  });
  const baked = {
    files: [{ url: './assets/monsters/green-blob.glb?v=1', asset: 'slime' }],
    poseLayers: true,
  };
  const missing = {
    files: [...baked.files, { url: './assets/monsters/mushnub.glb', asset: 'monster' }],
    poseLayers: true,
  };
  // Node has no WebGPU, so Lite is never offered here.
  assert.deepEqual(await stageRenderers(NO_STAGE_REQUIREMENTS), ['babylon', 'unity']);
  assert.deepEqual(await stageRenderers(baked), ['babylon', 'unity']);
  assert.deepEqual(await stageRenderers(missing), ['babylon']);
  assert.equal(await stageRenderer('unity', baked), 'unity');
  assert.equal(await stageRenderer('unity', missing), fallbackRenderer);
  assert.equal(await stageRenderer('babylon-lite', baked), fallbackRenderer);
  // The raid course asks the same question of its own stage.
  assert.equal(
    await stageRenderer('unity', stageRequirements(raidStageSpec())),
    fallbackRenderer,
    'a build without the course files cannot draw the raid',
  );
  assert.deepEqual(fetch.mock.calls[0].arguments, [
    'https://example.invalid/game/unity/survival/Build/Web.loader.js',
    { method: 'HEAD' },
  ]);
  // The build and its list are asked for once.
  assert.equal(fetch.mock.callCount(), 2);
});

test('a network error while probing the Unity build is asked again, a missing build is not', async (t) => {
  const answers = [() => Promise.reject(new TypeError('offline')), async () => ({ ok: false })];
  const fetch = page(t, () => answers.shift()());
  const { unityWebAvailable } =
    await import('../../../src/platform/browser/unity/unity-web.ts?probe');
  assert.equal(await unityWebAvailable(), false);
  assert.equal(await unityWebAvailable(), false);
  assert.equal(await unityWebAvailable(), false);
  // The offline answer was asked again; the missing build was kept.
  assert.equal(fetch.mock.callCount(), 2);
});
