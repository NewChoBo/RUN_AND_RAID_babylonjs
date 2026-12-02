import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  LoadAssetContainerAsync,
  NullEngine,
  Scene,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF/index.js';
import { createRaidHammerThrow } from '../../src/platform/browser/babylon/effects/heroes/hammer/hammer-throw.ts';
import { ModelMotion } from '../../src/platform/browser/babylon/actors/model-motion.ts';

test('each Hammer skin launches its equipped weapon and restores it after contact', async (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  for (const skin of ['default', 'doomguard', 'royalguard', 'warmachine']) {
    const scene = new Scene(engine);
    const rig = new TransformNode('hammer facing', scene);
    const path = new URL(
      `../../public/assets/raid/characters/hammer/models/hammer-${skin}.glb`,
      import.meta.url,
    );
    const model = await LoadAssetContainerAsync(new Uint8Array(readFileSync(path)), scene, {
      pluginExtension: '.glb',
      pluginOptions: { gltf: { animationStartMode: 0, skipMaterials: true } },
    });
    model.addAllToScene();
    model.meshes[0].parent = rig;
    const motion = new ModelMotion(model.animationGroups, ['fury'], 'fury');
    motion.once('fury', 17 / 30, 0);
    const body = model.meshes.find((mesh) => mesh.skeleton);
    const prop = model.transformNodes.find((node) => node.name === 'wp_bn');
    const original = [...body.getIndices()];
    const unrelated = body.clone('unused loaded actor mesh');
    const draw = createRaidHammerThrow(scene, (slot) => (slot === 0 ? rig : undefined));
    const launchTick = 17;
    const shot = {
      hero: 'hammer',
      caster: 0,
      target: 'wagon',
      skill: 3,
      launchTick,
      metersPerTick: 0.5,
      previous: { x: 0, height: 1.3, z: 0 },
      x: 0,
      height: 1.3,
      z: 0,
      impactTick: null,
    };
    draw({ tick: 16, runners: [], actions: [], homingShots: [] }, 0);
    assert.equal(scene.getMeshByName('Hammer thrown weapon'), null);
    draw({ tick: 17, runners: [], actions: [], homingShots: [shot] }, 0);
    const thrown = scene.getMeshByName('Hammer thrown weapon');
    const wake = scene.getMeshByName('Hammer flight wake');
    assert.ok(thrown?.isEnabled(), skin);
    assert.ok(wake?.isEnabled(), skin);
    assert.ok(thrown.getTotalVertices() > 100, skin);
    assert.equal(thrown.getTotalIndices() + body.getTotalIndices(), original.length, skin);
    assert.equal(thrown.material, body.material, skin);
    assert.deepEqual([...unrelated.getIndices()], original, skin);
    const origin = prop.computeWorldMatrix(true).getTranslation();
    assert.ok(Vector3.Distance(thrown.position, origin) < 2, skin);
    const launchRotation = thrown.rotationQuaternion.clone();
    shot.x = 1;
    shot.z = 3;
    draw({ tick: 21, runners: [], actions: [], homingShots: [shot] }, 0);
    assert.deepEqual(thrown.position.asArray(), [1, 1.3, 3], skin);
    assert.ok(!launchRotation.equals(thrown.rotationQuaternion), skin);
    shot.impactTick = 26;
    draw({ tick: 26, runners: [], actions: [], homingShots: [shot] }, 0);
    assert.ok(!thrown.isEnabled(), skin);
    assert.ok(!wake.isEnabled(), skin);
    assert.deepEqual([...body.getIndices()], original, skin);
    scene.dispose();
  }
});
