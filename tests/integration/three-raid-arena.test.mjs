import assert from 'node:assert/strict';
import test from 'node:test';
import { Raycaster, Scene, Texture, TextureLoader, Vector3 } from 'three';
import { raidRoadTravel } from '#game/raid/movement/runner-motion.ts';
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
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));

  function sample(tick, focusZ, worldZ) {
    draw(view, tick, 0, 0, focusZ);
    scene.updateMatrixWorld(true);
    paving.updateMatrix();
    ray.ray.origin.set(0, 5, worldZ);
    const [hit] = ray.intersectObject(road);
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
