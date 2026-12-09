import assert from 'node:assert/strict';
import test from 'node:test';
import { loadHeroes } from '#game/heroes/hero-catalog.ts';
import { HeroPractice } from '#game/survivors/hero-practice.ts';
import { buildTerrain } from '#game/terrain/build-terrain.ts';
import { createFlowField } from '#game/terrain/flow-field.ts';
import { hillHeight } from '#game/terrain/terrain.ts';
import { visibleSlots } from '#game/vision/vision.ts';

await loadHeroes(['hammer']);
const gentle = { kind: 'hill', x: 0, z: 0, halfX: 10, halfZ: 10, top: 2.5 };
const steep = { ...gentle, halfX: 3, halfZ: 3, top: 6 };
const bake = (shapes, base = 0) =>
  buildTerrain({
    id: 'hills',
    sizeX: 26,
    sizeZ: 26,
    cell: 0.5,
    spawn: { x: -11, z: 0 },
    base,
    shapes,
  });
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} differs from ${b}`);

test('elliptical cosine hills add their greatest height above base', () => {
  const hill = { ...gentle, x: 1, z: 2, halfZ: 4 };
  assert.equal(hillHeight([hill], 1, 2), 2.5);
  assert.equal(hillHeight([hill], 1, 6), 0);
  assert.equal(hillHeight([hill], 10, 5), 0);
  close(hillHeight([hill], 1, 3), 1.25 * (1 + Math.SQRT1_2));
  assert.equal(bake([steep, gentle], 1).groundAt(0, 0), 7);
});

test('the running body follows a gentle hill over the crest and stops on a steep climb', () => {
  for (const hill of [gentle, steep]) {
    const map = bake([hill]);
    const practice = new HeroPractice('hammer', 'practice', 1, map);
    const body = practice.match.combatants[0];
    Object.assign(body, { x: -11, z: 0, floor: 0 });
    let highest = 0;
    for (let tick = 0; tick < 300 && body.x < 11; tick++) {
      practice.step({ move: { x: 1, z: 0 }, jump: false, auto: false, shoot: false });
      close(body.floor, map.groundAt(body.x, body.z));
      highest = Math.max(highest, body.floor);
    }
    if (hill === gentle) {
      assert.ok(body.x >= 11 && highest > 2.49);
      assert.equal(body.floor, 0);
    } else {
      assert.ok(body.x > -4 && body.x < -1);
      assert.ok(map.move({ x: -11, z: 0 }, 22, 0, 0).x < -1);
    }
  }
});

test('absolute surfaces and hazards overlay the hill independently of authoring order', () => {
  const platform = { ...gentle, kind: 'platform', halfX: 1, halfZ: 1, top: 1 };
  const mire = { ...gentle, kind: 'hazard', effect: 'mire' };
  for (const shapes of [
    [gentle, platform, mire],
    [platform, mire, gentle],
  ]) {
    const map = bake(shapes);
    assert.equal(map.groundAt(0, 0), 1);
    assert.equal(map.hazardAt(2, 0), 'mire');
    assert.equal(map.standable(2, 0, 0), false);
    assert.equal(map.standable(2, 0, map.groundAt(2, 0)), true);
    assert.equal(map.rayBlocked({ x: -0.9, z: 0, y: 1.1 }, { x: 0.9, z: 0, y: 1.1 }), false);
  }
});

test('a long downhill stride loses the old summit height before the next ascent', () => {
  const valley = bake([
    { ...steep, x: -4 },
    { ...steep, x: 4 },
  ]);
  const end = valley.move({ x: -4, z: 0 }, 12, 0, 6);
  assert.ok(end.x > 1 && end.x < 3);
});

test('a hill occludes low sight and shots while an observer on the crest sees across', () => {
  const map = bake([gentle]);
  const target = { x: 11, z: 0, floor: 0, slot: 1, team: 1, respawn: 0 };
  for (const [x, seen] of [
    [-11, false],
    [0, true],
  ]) {
    const eye = { ...target, x, floor: map.groundAt(x, 0), slot: 0, team: 0 };
    assert.equal(map.rayBlocked({ ...eye, y: eye.floor + 1 }, { ...target, y: 1 }), !seen);
    assert.equal(visibleSlots([eye, target], 0, { radius: 30 }, map.rayBlocked).has(1), seen);
  }
  const small = bake([{ ...steep, x: 0.071, halfX: 0.015 }]);
  for (const [y, blocked] of [
    [5.9999, true],
    [6, false],
  ]) {
    assert.equal(small.rayBlocked({ x: 0, z: 0, y }, { x: 0.24, z: 0, y }), blocked);
  }
  assert.equal(small.rayBlocked({ x: 0, z: 0, y: 7 }, { x: 0.24, z: 0, y: 2 }), true);
  // This line clears the exact crest by 1 mm but cuts the descending face just beyond it.
  assert.equal(small.rayBlocked({ x: 0.061, z: 0, y: 6.201 }, { x: 0.081, z: 0, y: 5.801 }), true);
});

test('the field crosses a gentle hill, skirts a steep hill and matches probing every edge', () => {
  for (const hill of [gentle, steep]) {
    const map = bake([hill]);
    const fast = createFlowField(map, { radius: 0.25 });
    const slow = createFlowField({ ...map, shapes: undefined }, { radius: 0.25 });
    for (const field of [fast, slow]) field.retarget({ x: 11, z: 0 });
    for (let z = -12.5; z <= 12.5; z += 0.5) {
      for (let x = -12.5; x <= 12.5; x += 0.5) {
        assert.equal(fast.distanceAt(x, z), slow.distanceAt(x, z));
      }
    }
    const distance = fast.distanceAt(-11, 0);
    if (hill === gentle) assert.equal(distance, 22);
    else assert.ok(Number.isFinite(distance) && distance > 22);
  }
});
