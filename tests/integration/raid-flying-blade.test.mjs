import assert from 'node:assert/strict';
import test from 'node:test';
import { FreeCamera, NullEngine, Scene, Vector3, VertexBuffer, Viewport } from '@babylonjs/core';
import { RAID_CAMERA, raidCameraPose } from '../../src/game/raid/movement/raid-sight.ts';
import { createFlyingBlade } from '../../src/platform/babylon/raid/effects/raid-blade-wave.ts';

test('the Crescent has a broad bright face and three translucent trailing tips confined to one projectile', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const effect = createFlyingBlade(scene);
  effect.draw('horizontal', 0, 5, 0, 3);
  const blade = scene.getMeshByName('sword wave');
  const wide = blade.geometry;
  assert.equal(blade.subMeshes[0].indexCount, wide.getTotalIndices());
  const positions = blade.getVerticesData(VertexBuffer.PositionKind);
  const colors = blade.getVerticesData(VertexBuffer.ColorKind);
  const wake = [];
  for (let row = 0; row < blade.getTotalVertices() / 5; row++) {
    const p = row * 15,
      c = row * 20;
    assert.ok(positions[p] >= -1 && positions[p] <= 1);
    assert.equal(colors[c + 3], 1);
    assert.ok(colors[c + 15] > 0 && colors[c + 15] < 0.5);
    assert.equal(colors[c + 19], 0);
    wake.push(positions[p + 14]);
  }
  assert.equal(wake.filter((z, i) => z < 0 && z < wake[i - 1] && z < wake[i + 1]).length, 3);
  effect.hide();
  assert.ok(!blade.isEnabled());
  effect.draw('cross', 0, 5, 0, 3);
  assert.notEqual(blade.geometry, wide);
  assert.equal(scene.getMeshByName('crossing sword wave').geometry, blade.geometry);
  effect.draw('horizontal', 0, 5, 0, 3);
  assert.equal(blade.geometry, wide);
  assert.equal(blade.subMeshes[0].indexCount, wide.getTotalIndices());
  assert.deepEqual(
    scene.meshes.filter((mesh) => mesh.isEnabled()),
    [blade],
  );
});

test('an upright sword wave flying straight at the chase camera has a visible width', (t) => {
  const viewport = new Viewport(0, 0, 844, 390);
  const engine = new NullEngine({ renderWidth: viewport.width, renderHeight: viewport.height });
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const { eye, look } = raidCameraPose({ x: 0, z: 0 });
  const camera = new FreeCamera('chase', new Vector3(eye.x, eye.y, eye.z), scene);
  camera.fov = RAID_CAMERA.fov;
  camera.setTarget(new Vector3(look.x, look.y, look.z));
  const view = camera.getViewMatrix(true).multiply(camera.getProjectionMatrix(true));

  createFlyingBlade(scene).draw('upright', 0, 5, Math.PI, 1);
  const blade = scene.getMeshByName('sword wave');
  const world = blade.computeWorldMatrix(true);
  const vertices = blade.getVerticesData(VertexBuffer.PositionKind);
  const x = [];
  for (let i = 0; i < vertices.length; i += 3) {
    x.push(Vector3.Project(Vector3.FromArray(vertices, i), world, view, viewport).x);
  }
  assert.ok(Math.max(...x) - Math.min(...x) >= 2);
});
