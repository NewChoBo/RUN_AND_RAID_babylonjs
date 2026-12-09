import assert from 'node:assert/strict';
import test from 'node:test';
import { loadHeroes } from '../../../src/game/heroes/hero-catalog.ts';
import { HeroPractice } from '../../../src/game/survivors/hero-practice.ts';
import { feetHeight } from '../../../src/game/combat/combat-floor.ts';

await loadHeroes(['hammer', 'kali', 'alice']);
const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };
// The proving ground's north wall spans x -4..4 and z 20.5..21.5, four metres tall.
const wallSouth = 20.5;

function field(hero, at, encounter = 'terrain') {
  const practice = new HeroPractice(hero, encounter, 1);
  const runner = practice.match.combatants[0];
  Object.assign(runner, {
    x: at.x,
    z: at.z,
    floor: practice.terrain.groundAt(at.x, at.z),
    rage: 100,
  });
  return { practice, runner };
}
const walk = (practice, x, z, ticks) => {
  for (let i = 0; i < ticks; i++) practice.step({ ...idle, move: { x, z } });
};

test('a leap cannot be aimed into a wall or so close that the body would sit in it', () => {
  const { practice } = field('hammer', { x: 0, z: 17 });
  assert.equal(practice.previewSkill(1, { x: 0, z: 21 }).status, 'invalidGround');
  assert.equal(practice.previewSkill(1, { x: 0, z: 20.4 }).status, 'invalidGround');
  assert.equal(practice.previewSkill(1, { x: 0, z: 19.6 }).status, 'ready');
});

test('a body already pressed into a wall walks out of it', () => {
  const { practice, runner } = field('hammer', { x: 0, z: 20.3 });
  walk(practice, 0, -1, 15);
  assert.ok(runner.z < 19.5, `walked away to ${runner.z}`);
});

test('a dash on the ground stops at a wall instead of passing or sinking into it', () => {
  for (const z of [18, 14]) {
    const { practice, runner } = field('kali', { x: 0, z });
    practice.step({ ...idle, skill: 'r', target: { x: 0, z: z + 12 } });
    for (let i = 0; i < 40; i++) practice.step(idle);
    assert.ok(runner.z <= wallSouth - 0.5 + 1e-6, `stopped at ${runner.z} from ${z}`);
    walk(practice, 0, -1, 10);
    assert.ok(runner.z < wallSouth - 1, 'and walks away again');
  }
});

test('a push stops at a wall', () => {
  const { practice } = field('alice', { x: 0, z: 17.5 });
  const dummy = practice.match.combatants[1];
  Object.assign(dummy, { x: 0, z: 18.5, floor: 0, trainingDummy: false });
  practice.step({ ...idle, skill: 'q' });
  for (let i = 0; i < 30; i++) practice.step(idle);
  assert.ok(dummy.z <= wallSouth - 0.5 + 1e-6, `pushed to ${dummy.z}`);
});

test('a leap down from a ledge lands on the ground below on its landing tick, with no second fall', () => {
  const { practice, runner } = field('hammer', { x: -6, z: 8 });
  assert.equal(runner.floor, 2.6);
  practice.step({ ...idle, skill: 'w', target: { x: 0, z: 8 } });
  for (let i = 0; i < 30 && runner.leap === null; i++) practice.step(idle);
  for (let i = 0; i < 30 && runner.leap; i++) practice.step(idle);
  assert.equal(runner.floor, 0, 'on the ground the tick it lands');
  for (let i = 0; i < 20; i++) {
    practice.step(idle);
    assert.ok(!runner.air && !runner.jumping, 'and stays there');
  }
});

test('a leap up onto a ledge stands on it the tick it lands', () => {
  const { practice, runner } = field('hammer', { x: -6, z: 0.5 });
  practice.step({ ...idle, skill: 'w', target: { x: -6, z: 8 } });
  for (let i = 0; i < 30 && runner.leap === null; i++) practice.step(idle);
  for (let i = 0; i < 30 && runner.leap; i++) practice.step(idle);
  assert.equal(runner.floor, 2.6);
  assert.equal(feetHeight(runner), 2.6);
});

test('bodies start, and come back, on the ground where they stand', () => {
  const practice = new HeroPractice('hammer', 'terrain', 1);
  const floors = practice.match.combatants.map((r) => r.floor);
  assert.deepEqual(
    floors,
    practice.match.combatants.map((r) => practice.terrain.groundAt(r.x, r.z)),
  );
  assert.ok(floors.includes(4.2), 'the dummy on the high ledge starts on it');
  // The player falls on the high ledge and comes back at the field's start, on its ground.
  const runner = practice.match.combatants[0];
  Object.assign(runner, { x: 8, z: 15, floor: 4.2 });
  runner.hp = 0;
  runner.respawn = 1;
  practice.step(idle);
  assert.deepEqual({ x: runner.x, z: runner.z }, { x: 0, z: -15 });
  assert.equal(runner.floor, 0);
  assert.equal(runner.footing, undefined);
  for (let i = 0; i < 5; i++) practice.step(idle);
  assert.ok(!runner.air, 'no fall from the old height');
});

test('a jump off a ledge keeps falling at its pace over the lower ground', () => {
  const { practice, runner } = field('hammer', { x: -15.6, z: 8 });
  practice.step({ ...idle, move: { x: 1, z: 0 }, jump: true });
  const heights = [];
  for (let i = 0; i < 40 && (runner.jumping || runner.air || heights.length < 2); i++) {
    practice.step({ ...idle, move: { x: 1, z: 0 } });
    heights.push(feetHeight(runner));
  }
  assert.equal(runner.floor, 0);
  // Once past the top, every tick comes down at least as far as the one before.
  const top = heights.indexOf(Math.max(...heights));
  for (let i = top + 2; i < heights.length; i++)
    assert.ok(
      heights[i - 1] - heights[i] >= heights[i - 2] - heights[i - 1] - 1e-9 || heights[i] === 0,
      `steady fall at ${i}: ${heights.slice(top, i + 1).map((h) => h.toFixed(2))}`,
    );
});

test('a mire slows a body that wades, not one jumping over it', () => {
  const stride = (jump) => {
    const { practice, runner } = field('hammer', { x: -14.5, z: -20 });
    practice.step({ ...idle, move: { x: 1, z: 0 }, jump });
    for (let i = 0; i < 4; i++) practice.step({ ...idle, move: { x: 1, z: 0 } });
    return runner.x + 14.5;
  };
  assert.ok(stride(true) > stride(false) * 1.6);
});
