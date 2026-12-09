import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTerrain } from '../../../src/game/terrain/build-terrain.ts';
import { bodyHeight } from '../../../src/game/terrain/terrain.ts';
import { createFlowField } from '../../../src/game/terrain/flow-field.ts';
import { placementNear } from '../../../src/game/terrain/placement.ts';
import { feetHeight } from '../../../src/game/combat/combat-floor.ts';
import { HeroPractice } from '../../../src/game/survivors/hero-practice.ts';
import { loadHeroes } from '../../../src/game/heroes/hero-catalog.ts';
await loadHeroes(['hammer', 'rend']);

const beam = { kind: 'platform', x: 0, z: 0, halfX: 2, halfZ: 1, bottom: 2.5, height: 3 };
const post = { ...beam, kind: 'wall', bottom: 0, halfX: 0.2, height: 2.5 };
const yard = (...colliders) =>
  buildTerrain({
    id: 'arch',
    sizeX: 20,
    sizeZ: 20,
    cell: 0.5,
    base: 0,
    shapes: [],
    spawn: { x: 0, z: 0 },
    placements: [{ x: 0, z: 0, colliders }],
  });
const arch = yard(beam, { ...post, x: -1.8 }, { ...post, x: 1.8 });
const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };
const north = { ...idle, move: { x: 0, z: 1 } };

test('the arch has two floors, solid posts, and headroom beneath the beam', () => {
  assert.equal(arch.groundAt(0, 0), 3);
  assert.equal(arch.supportAt(0, 0, 0), 0);
  assert.equal(arch.supportAt(0, 0, 3), 3);
  for (const feet of [0, 3]) {
    assert.ok(arch.standable(0, 0, feet));
    assert.deepEqual(arch.move({ x: 0, z: -2 }, 0, 4, feet, 0.5), { x: 0, z: 2 });
  }
  assert.ok(arch.move({ x: 1.65, z: -2 }, 0, 4, 0, 0.5).z < -1);
  assert.equal(arch.supportAt(1.8, 0, 2.5), 0);
});

test('a low eave blocks a full-height body but clears a shorter one', () => {
  const low = yard({ ...beam, bottom: 1.5 });
  assert.equal(low.standable(0, 0, 0), false);
  assert.equal(low.standable(0, 0, 0, 1.5), true);
  const start = { x: 0, z: -2 };
  assert.ok(low.move(start, 0, 4, 0, 0.5).z < -1.49);
  assert.equal(low.move(start, 0, 4, 0, 0.5, 1.5).z, 2);
});

test('a step under a low ceiling needs room for the raised head', () => {
  const map = yard({ ...beam, bottom: 1.95 }, { ...beam, bottom: 0, height: 0.3 });
  assert.equal(map.standable(0, 0, 0), false);
  assert.ok(map.move({ x: 0, z: -2 }, 0, 4, 0, 0.4).z < -1);
  assert.equal(map.move({ x: 0, z: -2 }, 0, 4, 0, 0.4, 1.5).z, 2);
});

test('a flight of 30 cm box steps can be walked in one move', () => {
  const stairs = yard(
    ...Array.from({ length: 6 }, (_, i) => ({
      ...beam,
      z: i,
      halfZ: 0.5,
      bottom: 0,
      height: (i + 1) * 0.3,
    })),
  );
  const end = stairs.move({ x: 0, z: -1 }, 0, 6, 0, 0.4);
  assert.equal(end.z, 5);
  assert.ok(Math.abs(stairs.supportAt(0, 5, 1.5) - 1.8) < 1e-9);
});

test('rays cross the opening and hit the faces of the beam', () => {
  for (const [y, blocked] of [
    [1, false],
    [2.5, true],
    [2.9, true],
    [3, true],
    [3.1, false],
  ]) {
    assert.equal(arch.rayBlocked({ x: 0, z: -3, y }, { x: 0, z: 3, y }), blocked);
  }
  assert.ok(arch.rayBlocked({ x: 0, z: 0, y: 0.1 }, { x: 0, z: 0, y: 5 }));
  assert.ok(arch.rayBlocked({ x: 0, z: -2, y: 0.1 }, { x: 0, z: 2, y: 5 }));
});

test('ground navigation uses the opening and spawns fit below it', () => {
  const start = { x: 0, z: -3 },
    goal = { x: 0, z: 3 };
  for (const map of [arch, { ...arch, shapes: undefined }]) {
    const field = createFlowField(map, { cell: 1, radius: 0.5 });
    field.retarget(goal);
    assert.equal(field.distanceAt(start.x, start.z), 6);
    assert.deepEqual(field.directionAt(start.x, start.z), { dx: 0, dz: 1 });
  }
  const random = { next: () => 0 };
  const pick = placementNear(arch, 0.5);
  assert.deepEqual(pick({ x: 0, z: 0 }, random), { x: 0, z: 0 });
  assert.notDeepEqual(pick({ x: 1.5, z: 0 }, random), { x: 1.5, z: 0 });
});

test('practice walks beneath the bridge, jumps onto it from outside, and falls off', () => {
  const game = new HeroPractice('hammer', 'practice', 1, arch),
    r = game.combatant;
  Object.assign(r, { x: 0, z: -2, floor: 0 });
  for (let i = 0; i < 60 && r.z < 1.2; i++) {
    game.step(north);
    assert.equal(r.floor, 0);
  }
  assert.ok(r.z > 1);
  Object.assign(r, { z: -1.55 });
  game.match.jump(0);
  for (let i = 0; i < 30 && feetHeight(r) < 2.6; i++) game.step(idle);
  assert.ok(feetHeight(r) >= 2.6);
  for (let i = 0; i < 90 && r.z < -0.5; i++) game.step(north);
  assert.ok(r.z >= -0.5);
  for (let i = 0; i < 45; i++) game.step(idle);
  assert.equal(r.floor, 3);
  assert.equal(r.jumping, 0);
  let falling = false;
  for (let i = 0; i < 60; i++) {
    game.step(north);
    if (r.floor === 0 && r.air && feetHeight(r) > 0) falling = true;
  }
  assert.ok(falling);
  assert.equal(feetHeight(r), 0);
});

test('jumping beneath the arch strikes the underside and starts a fall', () => {
  const game = new HeroPractice('hammer', 'practice', 1, arch),
    r = game.combatant;
  game.match.jump(0);
  let contact = false;
  for (let i = 0; i < 50; i++) {
    game.step(idle);
    const head = feetHeight(r) + bodyHeight;
    assert.ok(head <= beam.bottom + 1e-9);
    if (Math.abs(head - beam.bottom) < 1e-9 && r.air?.speed === 0) contact = true;
  }
  assert.ok(contact);
  assert.equal(feetHeight(r), 0);
});

test('a fast fall lands on the first deck crossed within the tick', () => {
  const game = new HeroPractice(
      'hammer',
      'practice',
      1,
      yard(beam, { ...beam, bottom: 5, height: 5.2 }),
    ),
    r = game.combatant;
  Object.assign(r, {
    jumping: 2,
    floor: 0,
    air: { height: 7, speed: -6, elapsed: 20, second: false, thrust: false },
  });
  game.step(idle);
  assert.equal(r.floor, 5.2);
  assert.equal(r.air, null);
  assert.equal(r.jumping, 0);
});
