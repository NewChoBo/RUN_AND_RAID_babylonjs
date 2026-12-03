import assert from 'node:assert/strict';
import test from 'node:test';
import { Axis, NullEngine, Scene } from '@babylonjs/core';
import { Vector3 } from 'three';
import { RAID_CAMERA, raidCameraPose } from '#game/raid/movement/raid-sight.ts';
import { survivalCameraLens, survivalCameraPose } from '#presentation/survivors/survival-camera.ts';
import { createSceneCamera as babylonCamera } from '../../src/platform/browser/babylon/rendering/scene-camera.ts';
import { createSceneCamera as threeCamera } from '../../src/platform/browser/three/rendering/scene-camera.ts';

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} differs from ${expected}`);
}

test('raid and survival camera poses map to the same lens, eye and forward direction in both engines', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const survivalPose = survivalCameraPose({ x: 3, z: 12 }, 2);
  assert.deepEqual(survivalPose, {
    eye: { x: -4, y: 13.84, z: 1 },
    look: { x: 3, y: 0.84, z: 12 },
  });
  for (const [lens, pose] of [
    [RAID_CAMERA, raidCameraPose({ x: 2, z: 20 }, 9)],
    [survivalCameraLens, survivalPose],
  ]) {
    const babylon = babylonCamera(scene, 'test', lens, { x: 0, y: 0, z: 0 });
    const three = threeCamera(lens);
    babylon.setPose(pose);
    three.setPose(pose);
    babylon.camera.getViewMatrix();

    assert.deepEqual(babylon.camera.position.asArray(), [pose.eye.x, pose.eye.y, pose.eye.z]);
    assert.deepEqual(three.camera.position.toArray(), [-pose.eye.x, pose.eye.y, pose.eye.z]);
    close(babylon.camera.fov, (three.camera.fov * Math.PI) / 180);
    assert.equal(babylon.camera.minZ, three.camera.near);
    assert.equal(babylon.camera.maxZ, three.camera.far);
    const forward = babylon.camera.getDirection(Axis.Z);
    const reflected = three.camera.getWorldDirection(new Vector3());
    close(forward.x, -reflected.x);
    close(forward.y, reflected.y);
    close(forward.z, reflected.z);
  }
});
