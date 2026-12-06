import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { LoadAssetContainerAsync, NullEngine, Scene } from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import { createPoseSampler } from '@run-and-raid/engine-driver-babylon/pose.ts';
import { loadModel } from '@run-and-raid/engine-driver-three/models.ts';
import { Quaternion as ThreeQuaternion, Vector3 as ThreeVector } from 'three';

/**
 * The archive heroes without a skeleton move as one body (`Battle motion`); the bird keeps
 * flying. After a cast the next pose is the next clip's alone: nothing of the cast is left over
 * on the body, in either engine.
 */
const bodies = ['demon', 'ent', 'general', 'goblin', 'shaman', 'bird'];
const url = (hero) =>
  new URL(
    `../../../public/assets/raid/characters/${hero}/models/${hero}-default.glb`,
    import.meta.url,
  );
const casts = ['basic', 'pulse', 'bolt', 'field', 'fury'];
const at = { seconds: 0.4, loop: true, weight: 1 };

async function babylon(t, hero) {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const asset = await LoadAssetContainerAsync(new Uint8Array(readFileSync(url(hero))), scene, {
    pluginExtension: '.glb',
    pluginOptions: { gltf: { animationStartMode: 0, skipMaterials: true } },
  });
  const sampler = createPoseSampler(asset.animationGroups, {});
  const nodes = asset.transformNodes;
  return {
    pose: (layers) => sampler.pose(layers),
    read: () =>
      nodes.map((node) => [
        ...node.position.asArray(),
        ...(node.rotationQuaternion?.asArray() ?? node.rotation.asArray()),
      ]),
  };
}

async function three(t, hero) {
  // Three loads in a browser; give it the little of one it needs, and the model's bytes.
  const bytes = readFileSync(url(hero));
  const address = `https://models.test/${hero}/${bytes.length}.glb`;
  const fetch = globalThis.fetch;
  globalThis.document = { baseURI: 'https://models.test/' };
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
  t.after(() => {
    delete globalThis.document;
    delete globalThis.self;
    delete globalThis.createImageBitmap;
  });
  t.mock.method(globalThis, 'fetch', (target, options) =>
    String(target) === address ? Promise.resolve(new Response(bytes)) : fetch(target, options),
  );
  const controller = new AbortController();
  t.after(() => controller.abort());
  const model = await loadModel(
    { id: hero, url: address, asset: hero, scale: 1 },
    controller.signal,
  );
  const instance = model.instance();
  const nodes = [];
  instance.root.traverse((node) => nodes.push(node));
  return {
    pose: (layers) => instance.pose(layers),
    read: () => {
      instance.root.updateMatrixWorld(true);
      return nodes.map((node) => [
        ...node.position.toArray(),
        ...node.quaternion.toArray(),
        ...node.getWorldPosition(new ThreeVector()).toArray(),
        ...node.getWorldQuaternion(new ThreeQuaternion()).toArray(),
      ]);
    },
  };
}

const worst = (a, b) =>
  Math.max(...a.flatMap((row, i) => row.map((value, j) => Math.abs(value - b[i][j]))));

for (const hero of bodies) {
  for (const [name, driver] of [
    ['Babylon', babylon],
    ['Three', three],
  ]) {
    test(`${hero} (${name}): a cast leaves nothing on the body when running resumes`, async (t) => {
      const model = await driver(t, hero);
      model.pose([{ clip: 'run', ...at }]);
      const running = model.read();
      for (const clip of casts) {
        model.pose([{ clip, seconds: 0.3, loop: false, weight: 1 }]);
        model.pose([{ clip: 'run', ...at }]);
        const drift = worst(model.read(), running);
        assert.ok(drift < 1e-5, `${hero} after ${clip}: ${drift}`);
      }
      // Fallen and back up: the death pose leaves nothing either.
      model.pose([{ clip: 'fall', seconds: 2, loop: false, weight: 1 }]);
      model.pose([{ clip: 'run', ...at }]);
      assert.ok(worst(model.read(), running) < 1e-5, `${hero} after falling`);
    });
  }
}
