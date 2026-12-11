import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  LoadAssetContainerAsync,
  Matrix,
  NullEngine,
  Scene,
  TransformNode,
  Vector3,
  VertexBuffer,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF/index.js';
import { createPartAims } from '../../../packages/engine-driver-babylon/src/part-aim.ts';
import { ModelMotion } from '../../../src/platform/browser/babylon/actors/model-motion.ts';
import { hofFx } from '../../../src/content/combat/hero-fx/hof.ts';

const kinds = ['gun', 'ice', 'thunder'];

/** The middle of the forward rim of a mesh, in its own space, as it stands now. */
function rimOf(mesh) {
  const world = mesh.computeWorldMatrix(true);
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
  const vertices = [];
  for (let i = 0; i < positions.length; i += 3)
    vertices.push(Vector3.TransformCoordinates(Vector3.FromArray(positions, i), world));
  const front = Math.max(...vertices.map((v) => v.z));
  const rim = vertices.filter((v) => front - v.z <= 0.008);
  const centre = rim
    .reduce((sum, v) => sum.addInPlace(v), Vector3.Zero())
    .scaleInPlace(1 / rim.length);
  return { world: centre, local: Vector3.TransformCoordinates(centre, Matrix.Invert(world)) };
}

test('all nine original Hof barrels turn their bore to a target across chassis poses without turning the wheels', async (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const { gun: pattern, muzzles } = hofFx.turrets;
  for (const skin of ['default', 'astronaut', 'western'])
    for (const [index, kind] of kinds.entries()) {
      const path = `../../../public/assets/raid/characters/hof/turrets/hof-${skin}-${kind}.glb`;
      const asset = await LoadAssetContainerAsync(
        new Uint8Array(readFileSync(new URL(path, import.meta.url))),
        scene,
        {
          pluginExtension: '.glb',
          pluginOptions: { gltf: { animationStartMode: 0, skipMaterials: true } },
        },
      );
      asset.addAllToScene();
      const root = asset.meshes[0];
      const gun = asset.meshes.find((m) => new RegExp(pattern).test(m.name));
      const body = asset.meshes.find((m) => m.name.includes('Turret_Body'));
      assert.ok(gun && body, path);
      // The muzzle the frames fire from is where the loaded bore ends.
      const rest = rimOf(gun);
      const [height, reach] = muzzles[skin][index];
      assert.ok(Math.abs(rest.world.y - height) < 0.02, path + ' height ' + rest.world.y);
      assert.ok(Math.abs(rest.world.z - reach) < 0.02, path + ' reach ' + rest.world.z);
      const aim = createPartAims(asset, { gun: pattern });
      assert.ok(aim, path);
      const motion = new ModelMotion(asset.animationGroups, ['spawn', 'attack', 'run']);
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
        aim([{ part: 'gun', target: { x: target.x, y: target.y, z: target.z } }]);
        const pivot = gun.parent.computeWorldMatrix(true) && gun.parent.getAbsolutePosition();
        const muzzle = Vector3.TransformCoordinates(rest.local, gun.computeWorldMatrix(true));
        assert.ok(
          Vector3.Dot(muzzle.subtract(pivot).normalize(), target.subtract(pivot).normalize()) >
            0.9999,
          path + ' ' + clip,
        );
        assert.ok(body.computeWorldMatrix(true).equals(chassis), path + ' chassis');
      }
      // Without an aim the gun goes back to how the pose holds it.
      motion.once('run', 0.7, 1);
      aim(undefined);
      assert.equal(gun.parent.rotationQuaternion.w, 1, path + ' rest');
      placed.dispose();
      asset.dispose();
    }
});
