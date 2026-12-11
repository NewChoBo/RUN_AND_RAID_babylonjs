import assert from 'node:assert/strict';
import test from 'node:test';
import { createUnityStageDriver } from '../../../src/platform/browser/unity/stage-driver.ts';
import { ENGINE_CONTRACT_VERSION } from '@run-and-raid/engine-core/contract/driver.ts';
import { graphicsPreset } from '@run-and-raid/engine-core/runtime/graphics-preset.ts';
import {
  conformanceFrame,
  conformanceStage,
} from '@run-and-raid/engine-core/testing/conformance.ts';

const renderOptions = {
  ...graphicsPreset({ quality: 'high', strength: 'medium' }),
  pixelRatio: 1,
  api: 'auto',
  fpsLimit: null,
  reducedMotion: false,
  capture: false,
  debug: '',
};

const hello = JSON.stringify({
  version: ENGINE_CONTRACT_VERSION,
  finishes: [],
  assets: ['hammer', 'slime'],
  poseLayers: true,
  features: ['grading'],
  apis: [],
});
const report = JSON.stringify({
  models: [
    {
      id: 'hero',
      clips: [{ name: 'run', seconds: 0.8 }],
      box: { foot: 0, head: 1.8, halfWidth: 0.4, halfDepth: 0.3 },
      edges: [],
    },
  ],
});

/** A player that greets the driver and answers each stage and models message in order. */
function fakeUnity() {
  const sent = [];
  let closed = 0;
  let events;
  const start = (_canvas, given) => {
    events = given;
    queueMicrotask(() => events.hello(hello));
    return {
      send(kind, json) {
        sent.push({ kind, data: JSON.parse(json) });
        if (kind === 'stage' || kind === 'models') queueMicrotask(() => events.report(report));
        if (kind === 'warm') queueMicrotask(() => events.report('{"models":[]}'));
      },
      async close() {
        closed++;
      },
    };
  };
  return {
    start,
    sent,
    closed: () => closed,
    fail: (message) => events.failed(message),
    poses: (bones) => events.poses(JSON.stringify({ bones })),
  };
}

test('the Unity stage driver warms the stage and answers bones from the poses Unity sends', async () => {
  const unity = fakeUnity();
  const controller = new AbortController();
  const stage = await createUnityStageDriver(unity.start).open(
    {},
    renderOptions,
    controller.signal,
  );
  await stage.load(conformanceStage());
  await stage.warm({
    lights: [{ pattern: 'burst', roughness: 0.5 }],
    textures: [{ id: '/fx/spark.png', url: '/fx/spark.png', asset: 'spark', mask: 'luminance' }],
  });
  const warm = unity.sent.find(({ kind }) => kind === 'warm').data;
  assert.deepEqual(warm.lights, [{ pattern: 'burst', roughness: 0.5 }]);
  assert.equal(warm.textures[0].asset, 'spark');

  // The first question has no answer yet; the next frame asks Unity for the bone.
  assert.equal(stage.bonePoints(3, 'wp_bn', [{ x: 1, y: 0, z: 0 }]), undefined);
  stage.present(conformanceFrame());
  assert.deepEqual(unity.sent.at(-1).data.bones, [{ node: 3, bone: 'wp_bn' }]);
  unity.poses([
    {
      node: 3,
      bone: 'wp_bn',
      origin: { x: 1, y: 2, z: 3 },
      x: { x: 0, y: 0, z: 2 },
      y: { x: 0, y: 1, z: 0 },
      z: { x: -1, y: 0, z: 0 },
    },
  ]);
  assert.deepEqual(stage.bonePoints(3, 'wp_bn', [{ x: 1, y: 1, z: 1 }]), [{ x: 0, y: 3, z: 5 }]);
  controller.abort();
});

test('the Unity stage driver sends the contract as wire messages and reads its reports', async () => {
  const unity = fakeUnity();
  const driver = createUnityStageDriver(unity.start);
  const controller = new AbortController();
  const stage = await driver.open({}, renderOptions, controller.signal);
  assert.deepEqual(
    unity.sent.map(({ kind }) => kind),
    ['options'],
  );

  const loaded = await stage.load(conformanceStage());
  assert.equal(unity.sent[1].kind, 'stage');
  assert.equal(unity.sent[1].data.version, ENGINE_CONTRACT_VERSION);
  assert.deepEqual(loaded.models.hero.clips, [{ name: 'run', seconds: 0.8 }]);
  await stage.prepare([]);
  stage.present(conformanceFrame());
  stage.setOptions({ grading: 'strong' });
  assert.deepEqual(
    unity.sent.map(({ kind }) => kind),
    ['options', 'stage', 'models', 'frame', 'options'],
  );
  const frame = unity.sent[3].data;
  assert.ok(frame.discs.length > 0 && frame.bars.length > 0, 'draws travel grouped by kind');
  assert.equal(unity.sent[4].data.grading, 'strong');

  controller.abort();
  assert.equal(unity.closed(), 1);
  stage.present(conformanceFrame());
  assert.equal(unity.sent.length, 5, 'a closed stage sends nothing');
});

test('a Unity failure rejects the requests waiting for a report', async () => {
  const unity = fakeUnity();
  const start = (canvas, events, ratio, signal) => {
    const transport = unity.start(canvas, events, ratio, signal);
    return { ...transport, send: (kind) => kind !== 'stage' && transport.send(kind, '{}') };
  };
  const controller = new AbortController();
  const stage = await createUnityStageDriver(start).open({}, renderOptions, controller.signal);
  const loading = stage.load(conformanceStage());
  unity.fail('no shader');
  await assert.rejects(loading, /no shader/);
  await assert.rejects(stage.prepare([]), /no shader/);
  controller.abort();
});
