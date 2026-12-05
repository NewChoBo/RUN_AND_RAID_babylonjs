import assert from 'node:assert/strict';
import test from 'node:test';
import { provingGround } from '#content/terrain/proving-ground.ts';
import { buildTerrain } from '#game/terrain/build-terrain.ts';
import { flatTerrain } from '#game/terrain/terrain.ts';

const map = (shapes, limits) =>
  buildTerrain(
    { id: 'test', sizeX: 20, sizeZ: 20, cell: 0.5, base: 0, spawn: { x: 0, z: 0 }, shapes },
    limits,
  );
const rect = { x: 1, z: 0, halfX: 1, halfZ: 2 };
const platform = (top) => ({ ...rect, kind: 'platform', top });
const wall = { ...rect, kind: 'wall', top: 3 };
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} differs from ${b}`);

test('open terrain agrees with a flat field at its interior, boundary and beyond', () => {
  const field = flatTerrain(20),
    baked = map([]);
  assert.deepEqual(baked.bounds, field.bounds);
  for (const x of [-12, 0, 10]) {
    assert.equal(baked.groundAt(x, 0), field.groundAt(x, 0));
    assert.equal(baked.hazardAt(x, 0), field.hazardAt(x, 0));
    for (const feet of [-1, 0, 2]) {
      assert.equal(baked.standable(x, 0, feet), field.standable(x, 0, feet));
      assert.deepEqual(
        baked.move({ x, z: 0 }, 3, -12, feet, 0.4),
        field.move({ x, z: 0 }, 3, -12, feet, 0.4),
      );
      const a = { x, z: 0, y: feet },
        b = { x: 5, z: 2, y: 1 };
      assert.equal(baked.rayBlocked(a, b), field.rayBlocked(a, b));
    }
  }
});

test('step limit admits walking, jumping onto a ledge and descending', () => {
  const start = { x: -1, z: 0 };
  close(map([platform(0.45)]).move(start, 2, 0, 0).x, 1);
  const ledge = map([platform(0.451)]);
  const stop = ledge.move(start, 2, 0, 0).x;
  assert.ok(stop < 0);
  close(stop, 0);
  close(ledge.move(start, 2, 0, 0.3).x, 1);
  close(ledge.move({ x: 1, z: 0 }, -2, 0, 0.451).x, -1);
  assert.equal(map([platform(0.45)], { step: 0.2 }).standable(1, 0, 0), false);
});

test('a thin wall stops a fast diagonal move and preserves travel along the wall', () => {
  const terrain = map([{ ...wall, x: 0.13, halfX: 0.01, halfZ: 6 }]);
  assert.equal(terrain.standable(0.13, 0, 100), false);
  const start = { x: -4, z: -2 };
  const hit = terrain.move(start, 8, 4, 100);
  assert.ok(hit.x < 0.12);
  close(hit.x, 0.12);
  close(hit.z, 2);
  assert.deepEqual(terrain.move(start, 8, 4, 100), hit);
});

test('body radius stops at walls, tall steps and the map boundary', () => {
  for (const shape of [wall, platform(2)]) {
    const terrain = map([shape]);
    const hit = terrain.move({ x: -3, z: 0 }, 4, 0, 0, 0.4);
    assert.ok(hit.x + 0.4 < 0);
    close(hit.x, -0.4);
    close(terrain.move({ x: -3, z: 0 }, -10, 0, 0, 0.4).x, -9.6);
  }
});

test('a sliding rim stays outside a thin closed face on its positive side', () => {
  const terrain = map([{ ...wall, x: 0.01, halfX: 0.01, halfZ: 4 }]);
  const hit = terrain.move({ x: 2, z: -1 }, -4, 1.43, 0, 0.23);
  assert.ok(hit.x - 0.23 > 0.02);
  close(hit.x, 0.25);
  close(hit.z, 0.43);
});

test('ramp heights are continuous on either axis, including steep slopes', () => {
  for (const axis of ['x', 'z']) {
    const terrain = map([{ kind: 'ramp', x: 0, z: 0, halfX: 1, halfZ: 1, axis, from: 0, to: 6 }]);
    const point = (v) => (axis === 'x' ? { x: v, z: 0 } : { x: 0, z: v });
    for (const v of [-1, -0.87, 0.35, 1]) {
      const { x, z } = point(v);
      close(terrain.groundAt(x, z), (v + 1) * 3);
    }
    const delta = point(2.25);
    close(terrain.move(point(-1.25), delta.x, delta.z, 0)[axis], 1);
    close(terrain.move(point(-1.25), delta.x, delta.z, 0, 0.4)[axis], 1);
  }
});

test('rays hit walls and ledges below the top and pass at or above it', () => {
  for (const shape of [wall, platform(3)]) {
    const terrain = map([shape]);
    const ray = (y, z) => terrain.rayBlocked({ x: -4, z, y }, { x: 4, z, y });
    assert.equal(ray(2.99, 2), true);
    assert.equal(ray(3, 2), false);
    assert.equal(ray(4, 0), false);
    assert.equal(ray(2.99, 2.001), false);
    assert.equal(terrain.rayBlocked({ x: 1, y: 4, z: 0 }, { x: 1, y: 2, z: 0 }), true);
  }
});

test('closed shape edges respect overlays and exact corners inside a cell', () => {
  const hazard = { ...rect, kind: 'hazard', effect: 'pit' };
  const patch = { x: 0.81, z: 0.73, halfX: 0.12, halfZ: 0.16 };
  const terrain = map([
    wall,
    { ...platform(2), ...patch },
    hazard,
    { ...hazard, ...patch, effect: 'mire' },
  ]);
  const x = patch.x + patch.halfX,
    z = patch.z + patch.halfZ;
  assert.equal(terrain.hazardAt(x, z), 'mire');
  assert.equal(terrain.groundAt(x, z), 2);
  assert.equal(terrain.standable(x, z, 2), true);
  assert.equal(terrain.hazardAt(x + 0.001, z), 'pit');
  assert.equal(terrain.standable(x + 0.001, z, 9), false);
  assert.equal(terrain.hazardAt(2, 2), 'pit');
  assert.equal(terrain.hazardAt(2.001, 2), undefined);
});

test('outside floor follows the nearest map edge while standing and hazards end there', () => {
  const terrain = map([
    { ...platform(3), x: 10 },
    { ...rect, x: 10, kind: 'hazard', effect: 'pit' },
  ]);
  assert.equal(terrain.groundAt(17, 0), 3);
  assert.equal(terrain.standable(10, 0, 3), true);
  assert.equal(terrain.hazardAt(10, 0), 'pit');
  assert.equal(terrain.standable(10.01, 0, 3), false);
  assert.equal(terrain.hazardAt(10.01, 0), undefined);
});

test('proving ground spawn, stairs, jump platforms and connecting ramp are traversable as designed', () => {
  const terrain = buildTerrain(provingGround);
  const { x, z } = provingGround.spawn;
  assert.equal(terrain.groundAt(x, z), 0);
  assert.equal(terrain.standable(x, z, 0), true);
  assert.equal(terrain.hazardAt(x, z), undefined);
  let step = { x: -20, z: -8 };
  for (const top of [0.4, 0.8, 1.2]) {
    step = terrain.move(step, 2, 0, terrain.groundAt(step.x, step.z));
    assert.equal(terrain.groundAt(step.x, step.z), top);
  }
  for (const [x, z, top] of [
    [-18, 8, 1.6],
    [-6, 8, 2.6],
    [8, 15, 4.2],
  ]) {
    assert.equal(terrain.groundAt(x, z), top);
    assert.ok(terrain.move({ x: x - 4, z }, 4, 0, 0).x < x - 3);
  }
  close(terrain.move({ x: -6, z: -6 }, 0, 13, 0).z, 7);
  assert.equal(terrain.standable(8, 15, 3.2), false);
});
