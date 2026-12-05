import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { LoadAssetContainerAsync, NullEngine, Scene, Vector3 } from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import { Vector3 as ThreeVector } from 'three';
import { createPoseSampler } from '@run-and-raid/engine-driver-babylon/pose.ts';
import { loadModel } from '@run-and-raid/engine-driver-three/models.ts';
import { heroCarriedBones, heroLegMask } from '#presentation/actors/hero-rig.ts';

async function babylon(t, bytes, spec) {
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

async function three(t, bytes, spec) {
  const url = `https://models.test/${bytes.length}/hero.glb`;
  const controller = new AbortController();
  t.after(() => controller.abort());
  const model = await loadModel({ ...spec, url, scale: 1 }, controller.signal);
  const instance = model.instance();
  const position = (name) =>
    instance.root.getObjectByName(name).getWorldPosition(new ThreeVector());
  return {
    pose: instance.pose,
    hasWeapon: !!instance.root.getObjectByName('Bip001_Prop1'),
    hand: () => position('Bip001_R_Hand').toArray(),
    distance: () => position('Bip001_R_Hand').distanceTo(position('Bip001_Prop1')),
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
    `../../public/assets/raid/characters/${hero}/models/${hero}-default.glb`,
    import.meta.url,
  );
  for (const driver of [babylon, three]) {
    test(
      `${hero}: ${driver.name} keeps the authored weapon hold during a stride`,
      { skip: !existsSync(url) },
      async (t) => {
        const bytes = new Uint8Array(readFileSync(url));
        if (driver === three) {
          // Provide the browser loader with the GLB and a texture placeholder in Node.
          const fetch = globalThis.fetch;
          globalThis.document = { baseURI: 'https://models.test/' };
          t.after(() => {
            delete globalThis.document;
            delete globalThis.self;
            delete globalThis.createImageBitmap;
          });
          globalThis.self = globalThis;
          globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
          t.mock.method(globalThis, 'fetch', (url, options) =>
            String(url).endsWith('/hero.glb')
              ? Promise.resolve(new Response(bytes))
              : fetch(url, options),
          );
        }
        const masks = { legs: heroLegMask };
        const plain = await driver(t, bytes, { masks });
        const corrected = await driver(t, bytes, { masks, carried: heroCarriedBones });
        assert.equal(plain.hasWeapon, hero !== 'hammer');
        assert.equal(corrected.hasWeapon, plain.hasWeapon);
        for (const gait of ['run', 'idle']) {
          let before = 0;
          let after = 0;
          for (const seconds of [0.1, 0.25, 0.4]) {
            const body = { clip: 'basic', seconds, weight: 1, loop: false };
            plain.pose([body]);
            const authored = plain.hasWeapon ? plain.distance() : 0;
            const layers = [
              body,
              { clip: gait, seconds: 0.18, loop: true, weight: 1, mask: 'legs' },
            ];
            plain.pose(layers);
            for (let repeat = 0; repeat < 2; repeat++) {
              corrected.pose(layers);
              if (plain.hasWeapon) {
                before = Math.max(before, Math.abs(authored - plain.distance()));
                after = Math.max(after, Math.abs(authored - corrected.distance()));
              } else {
                // Hammer has no prop bone. Its hand must follow the identical layered path.
                assert.deepEqual(corrected.hand(), plain.hand());
              }
            }
            corrected.pose([body]);
            if (plain.hasWeapon) assert.ok(Math.abs(authored - corrected.distance()) <= 1e-3);
          }
          if (!plain.hasWeapon) continue;
          t.diagnostic(
            `${gait} maximum distance error: ${before.toPrecision(5)} -> ${after.toPrecision(5)}`,
          );
          assert.ok(before > 1e-3, `control ${gait}: ${before}`);
          assert.ok(after <= 1e-3, `${gait}: ${after}`);
        }
      },
    );
  }
}
