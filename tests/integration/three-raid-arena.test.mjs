import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Raycaster, Scene, Texture, TextureLoader, Vector3 } from 'three';
import {
  FreeCamera,
  NullEngine,
  Scene as BabylonScene,
  Vector3 as BabylonVector,
} from '@babylonjs/core';
import { RAID_CAMERA, raidCameraPose, raidCameraRig } from '#game/raid/movement/raid-sight.ts';
import { raidRoadTravel } from '#game/raid/movement/runner-motion.ts';
import { wagonCenter } from '#game/raid/arena/wagon.ts';
import { createViewportProjection } from '../../src/platform/browser/babylon/rendering/viewport-projection.ts';
import {
  createGameViewport,
  gameGroundPoint,
  threeX,
} from '@run-and-raid/engine-driver-three/game-coordinates.ts';
import { createRaidArena } from '../../src/platform/browser/three/raid/arena.ts';

test('Three raid paving scrolls with the road and keeps its phase when the plane follows the camera', (t) => {
  const paving = new Texture();
  t.mock.method(TextureLoader.prototype, 'load', () => paving);
  const modelVersions = Object.getOwnPropertyDescriptor(globalThis, '__MODEL_VERSIONS__');
  Object.defineProperty(globalThis, '__MODEL_VERSIONS__', { configurable: true, value: {} });
  const scene = new Scene();
  const controller = new AbortController();
  t.after(() => {
    controller.abort();
    if (modelVersions) Object.defineProperty(globalThis, '__MODEL_VERSIONS__', modelVersions);
    else delete globalThis.__MODEL_VERSIONS__;
  });
  const draw = createRaidArena(scene, controller.signal);
  const view = { tick: 0, healthChanges: [], runners: [{ team: 0 }], calls: [null], result: null };
  const road = scene.children.find((mesh) => mesh.material?.map === paving);
  assert.ok(road);
  assert.equal(road.geometry.parameters.width, 16);
  const joints = road.children.find((child) => child.isLineSegments);
  const positions = joints.geometry.getAttribute('position');
  const boundaries = [];
  for (let i = 0; i < positions.count; i += 2) {
    if (positions.getX(i) === positions.getX(i + 1)) boundaries.push(positions.getX(i) + 0);
  }
  assert.deepEqual(boundaries, [6, 4, 2, 0, -2, -4, -6]);
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));

  function sample(tick, focusZ, worldZ) {
    draw({
      view,
      roadTick: tick,
      subtick: 0,
      player: view.runners[0],
      focus: { x: 0, z: focusZ },
      wagon: wagonCenter(tick),
      wagonActive: true,
      reducedMotion: false,
      wagonHitAge: Infinity,
      fogOffset: 0,
    });
    scene.updateMatrixWorld(true);
    paving.updateMatrix();
    ray.ray.origin.set(0, 5, worldZ);
    const [hit] = ray.intersectObject(road, false);
    assert.ok(hit?.uv);
    return paving.transformUv(hit.uv).y;
  }

  const originalZ = 3.17;
  const first = sample(0, 0, originalZ);
  const nextTick = 3;
  const after = sample(nextTick, 0, originalZ - raidRoadTravel(nextTick));
  const recentered = sample(nextTick, 11, originalZ - raidRoadTravel(nextTick));
  assert.ok(Math.abs(first - after) < 1e-8, 'paving must move toward the runner');
  assert.ok(
    Math.abs(after - recentered) < 1e-8,
    'camera recentering must preserve the paving phase',
  );
});

test('Three and Babylon project the same game points and Three picks them in game coordinates', (t) => {
  const width = 960;
  const height = 540;
  const engine = new NullEngine({ renderWidth: width, renderHeight: height });
  t.after(() => engine.dispose());
  const scene = new BabylonScene(engine);
  const { eye, look } = raidCameraPose({ x: 2, z: -3 }, raidCameraRig('direction'));
  const babylon = new FreeCamera('raid', new BabylonVector(eye.x, eye.y, eye.z), scene);
  babylon.fov = RAID_CAMERA.fov;
  babylon.minZ = RAID_CAMERA.near;
  babylon.maxZ = RAID_CAMERA.far;
  babylon.setTarget(new BabylonVector(look.x, look.y, look.z));
  scene.render();
  const projectBabylon = createViewportProjection(scene, babylon);

  const three = new PerspectiveCamera(
    (RAID_CAMERA.fov * 180) / Math.PI,
    width / height,
    RAID_CAMERA.near,
    RAID_CAMERA.far,
  );
  three.position.set(threeX(eye.x), eye.y, eye.z);
  three.lookAt(threeX(look.x), look.y, look.z);
  three.updateMatrixWorld();
  const left = 17;
  const top = 35;
  const viewport = createGameViewport(three, {
    getBoundingClientRect: () => ({ left, top, width, height }),
  });
  for (const { x, z } of [
    { x: -2, z: 7 },
    { x: 4, z: 9 },
  ]) {
    const expected = projectBabylon(x, 0, z);
    assert.ok(expected);
    const screen = viewport.project(x, 0, z);
    assert.ok(Math.abs(expected.x - screen.x) < 1e-6);
    assert.ok(Math.abs(expected.y - screen.y) < 1e-6);
    const ray = viewport.ray({
      clientX: left + screen.x * width,
      clientY: top + screen.y * height,
    });
    const picked = gameGroundPoint(ray.at(-ray.origin.y / ray.direction.y, new Vector3()));
    assert.ok(Math.abs(picked.x - x) < 1e-8);
    assert.ok(Math.abs(picked.z - z) < 1e-8);
  }
});
