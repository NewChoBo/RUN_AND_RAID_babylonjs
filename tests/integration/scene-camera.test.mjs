import assert from 'node:assert/strict';
import test from 'node:test';
import { Axis, NullEngine, Scene } from '@babylonjs/core';
import { Vector3 } from 'three';
import { RAID_CAMERA, raidCameraPose, raidCameraRig } from '#game/raid/movement/raid-sight.ts';
import { survivalCameraLens, survivalCameraPose } from '#presentation/survivors/survival-camera.ts';
import { createSceneCamera as babylonCamera } from '../../src/platform/browser/babylon/rendering/scene-camera.ts';
import { createSceneCamera as threeCamera } from '../../src/platform/browser/three/rendering/scene-camera.ts';
import { createSceneViewport } from '../../src/platform/browser/babylon/rendering/scene-viewport.ts';
import { createGameViewport } from '../../src/platform/browser/three/game-coordinates.ts';
import {
  perspectiveViewport,
  visibleProjectedPoint,
} from '#presentation/camera/perspective-viewport.ts';
import { groundPointAt, pickGroundAim } from '#presentation/combat/ground-aim.ts';

function close(actual, expected, tolerance = 1e-6) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} differs from ${expected}`);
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
    [RAID_CAMERA, raidCameraPose({ x: 2, z: 20 }, raidCameraRig('target'))],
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

test('viewport adapters agree on ground aim and the displayed cursor at cast range', (t) => {
  const engine = new NullEngine({ renderWidth: 1600, renderHeight: 800 });
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const caster = { x: 2, z: 20 };
  const pose = raidCameraPose(caster);
  const babylon = babylonCamera(scene, 'test', RAID_CAMERA, pose.eye);
  const three = threeCamera(RAID_CAMERA);
  const bounds = { left: 20, top: 30, width: 800, height: 400 };
  const surface = { getBoundingClientRect: () => bounds };
  babylon.setPose(pose);
  scene.render();
  three.camera.aspect = bounds.width / bounds.height;
  three.camera.updateProjectionMatrix();
  three.setPose(pose);
  const left = createSceneViewport(babylon.camera, surface);
  const right = createGameViewport(three.camera, surface).viewport;
  const ground = { x: 7, y: 0, z: 32 };
  const cursor = left.projectToScreen(ground);
  // Babylon unprojects through a float matrix; compare in sub-pixel and sub-millimetre units.
  const projectionTolerance = 0.001;
  for (const viewport of [left, right]) {
    const projected = viewport.projectToScreen(ground);
    close(projected.clientX, cursor.clientX, projectionTolerance);
    close(projected.clientY, cursor.clientY, projectionTolerance);
    const picked = groundPointAt(viewport, cursor);
    close(picked.x, ground.x, projectionTolerance);
    close(picked.z, ground.z, projectionTolerance);
    const limited = pickGroundAim(viewport, cursor, caster, 6);
    const release = pickGroundAim(viewport, limited.limitedCursor, caster, 6);
    close(Math.hypot(limited.point.x - caster.x, limited.point.z - caster.z), 6);
    close(release.point.x, limited.point.x, projectionTolerance);
    close(release.point.z, limited.point.z, projectionTolerance);
  }
  bounds.width = 0;
  for (const viewport of [left, right])
    assert.equal(pickGroundAim(viewport, cursor, caster, 6), undefined);
});

test('normalized game-space projection agrees across browser cameras and the native-host math', (t) => {
  const lens = { fov: Math.PI / 3, near: 1, far: 20 };
  const pose = { eye: { x: 1, y: 2, z: 3 }, look: { x: 1, y: 2, z: 4 } };
  const bounds = { left: 37, top: 53, width: 300, height: 600 };
  const rect = () => bounds;
  const surface = { getBoundingClientRect: rect };
  const three = threeCamera(lens);
  three.camera.aspect = bounds.width / bounds.height;
  three.camera.updateProjectionMatrix();
  three.setPose(pose);
  const pure = perspectiveViewport(() => pose, lens, rect);
  const viewports = [pure, createGameViewport(three.camera, surface).viewport];
  for (const halfZ of [false, true]) {
    for (const reverse of [false, true]) {
      const engine = new NullEngine({ renderWidth: 600, renderHeight: 1200 });
      t.after(() => engine.dispose());
      // Exercise Babylon's actual full-/half-range projection matrix generation without a GPU.
      engine.isNDCHalfZRange = halfZ;
      engine.useReverseDepthBuffer = reverse;
      const scene = new Scene(engine);
      const camera = babylonCamera(scene, 'projection', lens, pose.eye);
      camera.setPose(pose);
      viewports.push(createSceneViewport(camera.camera, surface));
    }
  }
  for (const [x, y, z, visible] of [
    [0, 0, 5, true],
    [0.25, 0.5, 3, true],
    [4, 0, 3, false],
    [0, -8, 2, false],
    [0, 0, 0.5, false],
    [0, 0, 22, false],
    [0, 0, -2, false],
  ]) {
    const point = { x: pose.eye.x + x, y: pose.eye.y + y, z: pose.eye.z + z };
    const expected = pure.project(point);
    for (const viewport of viewports) {
      const result = viewport.project(point);
      close(result.x, expected.x);
      close(result.y, expected.y);
      close(result.depth, expected.depth);
      assert.equal(!!visibleProjectedPoint(result), visible);
      const screen = viewport.projectToScreen(point);
      close(screen.clientX, bounds.left + expected.x * bounds.width, 0.001);
      close(screen.clientY, bounds.top + expected.y * bounds.height, 0.001);
    }
  }
  for (const viewport of viewports) {
    close(viewport.project(pose.look).depth, -1);
    close(viewport.project({ ...pose.eye, z: pose.eye.z + lens.far }).depth, 1);
  }
});
