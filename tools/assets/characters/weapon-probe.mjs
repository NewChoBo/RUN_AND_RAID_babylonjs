import { existsSync, readFileSync } from 'node:fs';
import { LoadAssetContainerAsync, Scene, TransformNode } from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import { createPoseSampler } from '@run-and-raid/engine-driver-babylon/pose.ts';

/**
 * A hero's battle model on a scene of its own, and where its weapon is in any pose: the
 * `Bip001 Prop1` bone, or the right hand without one, or a point a metre ahead of a body with no
 * bones, which lunges and turns as a whole. Nothing when the model is missing; `weaponAt` is absent
 * when the model has no weapon to follow. Dispose `scene` when done.
 */
export async function loadWeaponProbe(engine, hero) {
  const url = `public/assets/raid/characters/${hero}/models/${hero}-default.glb`;
  if (!existsSync(url)) return undefined;
  const scene = new Scene(engine);
  const asset = await LoadAssetContainerAsync(new Uint8Array(readFileSync(url)), scene, {
    pluginExtension: '.glb',
    pluginOptions: { gltf: { animationStartMode: 0, skipMaterials: true } },
  });
  const node = (name) => asset.transformNodes.find((each) => each.name === name);
  const body = node('Battle motion');
  const ahead = body && new TransformNode('strike probe', scene);
  if (ahead) {
    ahead.parent = body;
    ahead.position.set(0, 1, 1);
  }
  const weapon = node('Bip001 Prop1') ?? node('Bip001 R Hand') ?? ahead;
  const sampler = createPoseSampler(asset.animationGroups, {});
  /** The weapon's world position with `clip` posed at `seconds`. */
  const weaponAt = (clip, seconds) => {
    sampler.pose([{ clip, seconds, loop: false, weight: 1 }]);
    for (const each of asset.transformNodes) each.computeWorldMatrix(true);
    weapon.computeWorldMatrix(true);
    return weapon.getAbsolutePosition().clone();
  };
  return { scene, clips: sampler.clips, ...(weapon && { weaponAt }) };
}
