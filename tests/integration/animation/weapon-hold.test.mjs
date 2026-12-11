import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { LoadAssetContainerAsync, NullEngine, Scene, Vector3 } from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import { createPoseSampler } from '@run-and-raid/engine-driver-babylon/pose.ts';
import { heroLegMask } from '#presentation/actors/hero-rig.ts';

async function loadBabylon(t, bytes, spec) {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const asset = await LoadAssetContainerAsync(bytes, new Scene(engine), {
    pluginExtension: '.glb',
    pluginOptions: { gltf: { animationStartMode: 0, skipMaterials: true } },
  });
  const sampler = createPoseSampler(asset.animationGroups, spec);
  const bone = (name) => asset.transformNodes.find((node) => node.name === name);
  const position = (name) => bone(name).computeWorldMatrix(true).getTranslation();
  return {
    pose: sampler.pose,
    hasWeapon: !!bone('Bip001 Prop1'),
    hand: () => position('Bip001 R Hand').asArray(),
    distance: () => Vector3.Distance(position('Bip001 R Hand'), position('Bip001 Prop1')),
  };
}

// The released heroes with a weapon bone, Hammer without one, and the archive heroes with one.
for (const hero of [
  'rildin',
  'alice',
  'kaiken',
  'magnus',
  'theresa',
  'jade',
  'hammer',
  'airi',
  'elfprince',
  'orc',
  'silurian',
]) {
  const url = new URL(
    `../../../public/assets/raid/characters/${hero}/models/${hero}-default.glb`,
    import.meta.url,
  );
  test(
    `${hero}: Babylon keeps the authored weapon hold during a stride, as the model is`,
    { skip: !existsSync(url) },
    async (t) => {
      const bytes = new Uint8Array(readFileSync(url));
      // The weapon bones hang from the spine like the arms (tools/assets/characters/weapon_bones.py), so
      // an attack over running or standing legs keeps the weapon where the attack puts it.
      const model = await loadBabylon(t, bytes, { masks: { legs: heroLegMask } });
      for (const gait of ['run', 'idle']) {
        let error = 0;
        for (const seconds of [0.1, 0.25, 0.4]) {
          const body = { clip: 'basic', seconds, weight: 1, loop: false };
          model.pose([body]);
          const authored = model.hasWeapon ? model.distance() : 0;
          model.pose([body, { clip: gait, seconds: 0.18, loop: true, weight: 1, mask: 'legs' }]);
          if (model.hasWeapon) error = Math.max(error, Math.abs(authored - model.distance()));
        }
        t.diagnostic(`${gait} maximum distance error: ${error.toPrecision(5)}`);
        assert.ok(error <= 1e-3, `${gait}: ${error}`);
      }
    },
  );
}
