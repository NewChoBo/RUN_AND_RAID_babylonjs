import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { LoadAssetContainerAsync, NullEngine, Scene } from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import { createPoseSampler } from '@run-and-raid/engine-driver-babylon/pose.ts';

/**
 * The archive heroes without a skeleton move as one body (`Battle motion`); the bird keeps
 * flying. After a cast the next pose is the next clip's alone: nothing of the cast is left over
 * on the body.
 */
const bodies = ['demon', 'ent', 'general', 'goblin', 'shaman', 'bird'];
const url = (hero) =>
  new URL(
    `../../../public/assets/raid/characters/${hero}/models/${hero}-default.glb`,
    import.meta.url,
  );
const casts = ['basic', 'pulse', 'bolt', 'field', 'fury'];
const at = { seconds: 0.4, loop: true, weight: 1 };

async function loadBabylon(t, hero) {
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

const worst = (a, b) =>
  Math.max(...a.flatMap((row, i) => row.map((value, j) => Math.abs(value - b[i][j]))));

for (const hero of bodies) {
  test(`${hero}: a cast leaves nothing on the body when running resumes`, async (t) => {
    const model = await loadBabylon(t, hero);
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
