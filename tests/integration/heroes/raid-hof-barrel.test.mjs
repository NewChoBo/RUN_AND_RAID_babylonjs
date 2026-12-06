import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  LoadAssetContainerAsync,
  NullEngine,
  Scene,
  TransformNode,
  Vector3,
  VertexBuffer,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF/index.js';
import { ModelMotion } from '../../../src/platform/browser/babylon/actors/model-motion.ts';
import { bindHofBarrel } from '../../../src/platform/browser/babylon/effects/heroes/hof/hof-barrel.ts';
import { createHofShotEffects } from '../../../src/platform/browser/babylon/effects/heroes/hof/hof-shots.ts';

test('three Hof firing forms use independent clocks, latch one muzzle per shot and leave no stale contact', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine),
    fx = createHofShotEffects(scene);
  const from = new Vector3(1, 0.7, -4);
  const target = new Vector3(-4, 2, 6);
  const gun = { slot: 0, tick: 60, impactTick: 60, x: 1, toY: 1, z: 5 };
  const ice = { ...gun, slot: 1, impactTick: 69 };
  let opens = 0;
  const muzzle = () => {
    opens++;
    return from.clone();
  };
  fx.begin();
  fx.shot(gun, 1, muzzle);
  fx.shot(ice, 1, muzzle);
  fx.beam(from, target, false);
  fx.end();
  const live = (name) => scene.getMeshByName(name).isEnabled();
  const close = (actual, expected) =>
    assert.ok(Vector3.Distance(actual, expected) < 0.00001, actual + ' vs ' + expected);
  assert.ok(live('Hof gun tracer') && live('Hof ice shard') && live('Hof current beam'));
  const mat = scene.getMeshByName('Hof current beam').computeWorldMatrix(true);
  close(Vector3.TransformCoordinates(new Vector3(0, -0.5, 0), mat), from);
  close(Vector3.TransformCoordinates(new Vector3(0, 0.5, 0), mat), target);
  // A runner has moved and gained height. The flying ice follows the updated target, its source stays fixed.
  ice.x = 3;
  ice.toY = 2.5;
  fx.begin();
  fx.shot(ice, 4.5, muzzle);
  fx.end();
  close(
    scene.getMeshByName('Hof ice shard').position,
    Vector3.Center(from, new Vector3(3, 2.5, 5)),
  );
  assert.equal(opens, 2);
  assert.ok(!live('Hof gun tracer') && !live('Hof current beam') && !live('Hof current contact'));
  fx.begin();
  fx.shot(ice, 9, muzzle);
  fx.end();
  for (const name of ['Hof ice shard', 'Hof frost dust', 'Hof muzzle flash'])
    assert.equal(live(name), false, name);
});

test('all nine original Hof barrels follow their live bore across chassis poses without turning the wheels', async (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  for (const skin of ['default', 'astronaut', 'western'])
    for (const kind of ['gun', 'ice', 'thunder']) {
      const path = `../../../public/assets/raid/characters/hof/turrets/hof-${skin}-${kind}.glb`;
      const asset = await LoadAssetContainerAsync(
        new Uint8Array(readFileSync(new URL(path, import.meta.url))),
        scene,
        {
          pluginExtension: '.glb',
          pluginOptions: { gltf: { animationStartMode: 0, skipMaterials: true } },
        },
      );
      const model = asset.instantiateModelsToScene((s) => s);
      const root = model.rootNodes[0];
      const gun = root.getChildMeshes().find((m) => m.name.includes('Turret_Gun'));
      const body = root.getChildMeshes().find((m) => m.name.includes('Turret_Body'));
      const motion = new ModelMotion(model.animationGroups, ['spawn', 'attack', 'run']);
      motion.once('attack', 0, 1);
      const positions = gun.getVerticesData(VertexBuffer.PositionKind);
      const vertices = [];
      for (let i = 0; i < positions.length; i += 3)
        vertices.push(
          Vector3.TransformCoordinates(
            Vector3.FromArray(positions, i),
            gun.computeWorldMatrix(true),
          ),
        );
      const front = Math.max(...vertices.map((v) => v.z));
      const rim = vertices.filter((v) => front - v.z <= 0.008);
      const expected = rim
        .reduce((sum, v) => sum.addInPlace(v), Vector3.Zero())
        .scaleInPlace(1 / rim.length);
      const barrel = bindHofBarrel(gun);
      const sampled = barrel.muzzle(Vector3.Zero());
      assert.ok(Vector3.Distance(sampled, expected) < 1e-4, path);
      assert.ok(sampled.z > 0.5 && sampled.z < 0.8 && sampled.y > 0.6 && sampled.y < 0.85, path);
      const placed = new TransformNode('installation', scene);
      placed.position.set(3.4, 0, -7.1);
      root.parent = placed;
      for (const [target, clip, seconds] of [
        [new Vector3(-2, 2.3, 8), 'attack', 0],
        [new Vector3(5.4, 2, -13), 'attack', 0.21],
        [new Vector3(7, 0.8, -5.3), 'run', 0.7],
      ]) {
        motion.once(clip, seconds, 1);
        const chassis = body.computeWorldMatrix(true).clone();
        barrel.aim(target);
        barrel.muzzle(sampled);
        const pivot = gun.parent.getAbsolutePosition();
        assert.ok(
          Vector3.Dot(sampled.subtract(pivot).normalize(), target.subtract(pivot).normalize()) >
            0.9999,
          path + ' ' + clip,
        );
        assert.ok(body.computeWorldMatrix(true).equals(chassis), path + ' chassis');
      }
      model.dispose();
      placed.dispose();
      asset.dispose();
    }
});
