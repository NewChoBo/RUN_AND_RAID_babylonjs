import assert from 'node:assert/strict';
import test from 'node:test';
import { loadHeroes } from '../../../src/game/heroes/hero-catalog.ts';
import { HeroPractice } from '../../../src/game/survivors/hero-practice.ts';
import { feetHeight } from '../../../src/game/combat/combat-floor.ts';

await loadHeroes(['hammer', 'longshot']);
const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };

/**
 * A small map without the baked grid: a 1.6 m platform east of the start, a 0.4 m step west of
 * it, open ground elsewhere. Moves are short, so a body is checked only where it would stop.
 */
function stubMap() {
  const step = 0.45;
  const groundAt = (x, z) =>
    x >= 2 && x <= 6 && Math.abs(z) <= 2 ? 1.6 : x >= -6 && x <= -2 && Math.abs(z) <= 2 ? 0.4 : 0;
  const standable = (x, z, feet) =>
    Math.abs(x) <= 30 && Math.abs(z) <= 30 && groundAt(x, z) - feet <= step;
  return {
    id: 'stub',
    limits: { step },
    bounds: { minX: -30, maxX: 30, minZ: -30, maxZ: 30 },
    groundAt,
    supportAt: groundAt,
    standable,
    move(from, dx, dz, feet, radius = 0) {
      const ok = (x, z) =>
        [-radius, radius].every((ox) =>
          [-radius, radius].every((oz) => standable(x + ox, z + oz, feet)),
        );
      if (ok(from.x + dx, from.z + dz)) return { x: from.x + dx, z: from.z + dz };
      if (ok(from.x + dx, from.z)) return { x: from.x + dx, z: from.z };
      if (ok(from.x, from.z + dz)) return { x: from.x, z: from.z + dz };
      return { x: from.x, z: from.z };
    },
    rayBlocked: () => false,
    hazardAt: () => undefined,
  };
}

function field(hero = 'hammer') {
  const practice = new HeroPractice(hero, 'practice', 1, stubMap());
  const runner = practice.match.combatants[0];
  Object.assign(runner, { x: 0, z: 0 });
  return { practice, runner };
}
const walk = (practice, x, ticks, extra = {}) => {
  for (let i = 0; i < ticks; i++) practice.step({ ...idle, move: { x, z: 0 }, ...extra });
};

test('a platform higher than a step stops a body that walks into it', () => {
  const { practice, runner } = field();
  walk(practice, 1, 60);
  assert.ok(runner.x < 2 && runner.x > 1.2, `stopped short of the edge at ${runner.x}`);
  assert.equal(runner.floor, 0);
});

test('a jump carries a body onto the platform, where it lands and stands', () => {
  const { practice, runner } = field();
  Object.assign(runner, { x: 0.8 });
  practice.step({ ...idle, move: { x: 1, z: 0 }, jump: true });
  // Run on until it comes down: about a metre and a half a fifth of a second at 7 m/s.
  for (let i = 0; i < 60 && (runner.jumping || runner.air || runner.floor === 0); i++) {
    practice.step({ ...idle, move: { x: runner.x < 3.5 ? 1 : 0, z: 0 } });
    if (runner.floor === 1.6) break;
  }
  for (let i = 0; i < 30 && (runner.jumping || runner.air); i++) practice.step(idle);
  assert.ok(runner.x > 2, 'it went over the edge');
  assert.equal(runner.floor, 1.6, 'it stands on the platform');
  assert.equal(runner.jumping, 0);
  assert.ok(Math.abs(feetHeight(runner) - 1.6) < 1e-9);
});

test('walking off the platform falls to the ground below', () => {
  const { practice, runner } = field();
  Object.assign(runner, { x: 4, floor: 1.6 });
  walk(practice, 1, 12);
  assert.ok(runner.x > 6, 'it walked past the edge');
  assert.ok(runner.air || runner.jumping, 'it is falling');
  const heights = [];
  for (let i = 0; i < 40 && (runner.air || runner.jumping); i++) {
    practice.step(idle);
    heights.push(feetHeight(runner));
  }
  assert.equal(runner.floor, 0);
  assert.ok(!runner.air && !runner.jumping, 'it landed');
  for (let i = 1; i < heights.length; i++) assert.ok(heights[i] <= heights[i - 1] + 1e-9);
});

test('a step no higher than the limit is walked up and down', () => {
  const { practice, runner } = field();
  walk(practice, -1, 12);
  assert.ok(runner.x < -2, 'it climbed the step');
  assert.equal(runner.floor, 0.4);
  assert.ok(!runner.air && !runner.jumping, 'without a jump');
  walk(practice, -1, 24);
  assert.ok(runner.x < -6);
  assert.equal(runner.floor, 0);
  assert.ok(!runner.air, 'and stepped down without a fall');
});

test('on the proving ground a hero walks the stairs and ramp, jumps a ledge, and not the high one', async () => {
  const { buildTerrain } = await import('#game/terrain/build-terrain.ts');
  const { provingGround } = await import('#content/terrain/proving-ground.ts');
  const map = buildTerrain(provingGround);
  const at = (x, z, floor = map.groundAt(x, z)) => {
    const practice = new HeroPractice('hammer', 'practice', 1, map);
    const runner = practice.match.combatants[0];
    Object.assign(runner, { x, z, floor });
    return { practice, runner };
  };
  const head = (practice, x, z, ticks, jump = false) => {
    for (let i = 0; i < ticks; i++)
      practice.step({ ...idle, move: { x, z }, jump: jump && i === 0 });
  };
  // Stairs: three treads of 0.4 m, walked from the west.
  let { practice, runner } = at(-21, -8);
  head(practice, 1, 0, 30);
  assert.equal(runner.floor, 1.2, 'up the stairs on foot');
  // Ramp: walked north onto the 2.6 m platform.
  ({ practice, runner } = at(-6, -7));
  head(practice, 0, 1, 60);
  assert.ok(runner.z > 5);
  assert.ok(Math.abs(runner.floor - 2.6) < 1e-9, `on the platform at ${runner.floor}`);
  // The 1.6 m ledge stops a walk and takes a jump.
  ({ practice, runner } = at(-23, 8));
  head(practice, 1, 0, 20);
  assert.equal(runner.floor, 0);
  head(practice, 1, 0, 12, true);
  for (let i = 0; i < 30 && (runner.jumping || runner.air); i++) practice.step(idle);
  assert.equal(runner.floor, 1.6, 'onto the ledge with a jump');
  // The 4.2 m ledge is out of a single jump's reach.
  ({ practice, runner } = at(3, 15));
  head(practice, 1, 0, 30, true);
  for (let i = 0; i < 30 && (runner.jumping || runner.air); i++) practice.step(idle);
  assert.equal(runner.floor, 0);
  assert.ok(runner.x < 5, 'it stayed below the high ledge');
});

test('a pit hurts a body that walks in and puts it back where it last stood; a mire slows it', async () => {
  const { buildTerrain } = await import('#game/terrain/build-terrain.ts');
  const { provingGround } = await import('#content/terrain/proving-ground.ts');
  const { pitFallShare } = await import('#game/combat/combat-floor.ts');
  const map = buildTerrain(provingGround);
  // The pit spans x 19 to 23 at z 12.
  let practice = new HeroPractice('hammer', 'practice', 1, map);
  let runner = practice.match.combatants[0];
  Object.assign(runner, { x: 16, z: 12 });
  const hp = runner.hp;
  let fell = false;
  for (let i = 0; i < 30 && !fell; i++) {
    practice.step({ ...idle, move: { x: 1, z: 0 } });
    fell = runner.hp < hp;
  }
  assert.ok(fell, 'it fell in');
  assert.equal(hp - runner.hp, Math.round(runner.stats.hp * pitFallShare));
  assert.ok(runner.x < 19, `back on safe ground at ${runner.x}`);
  assert.equal(map.hazardAt(runner.x, runner.z), undefined);
  // The mire spans x -15 to -9 at z -20: the same steps cover half the ground in it.
  const stride = (x) => {
    practice = new HeroPractice('hammer', 'practice', 1, map);
    runner = practice.match.combatants[0];
    Object.assign(runner, { x, z: -20 });
    for (let i = 0; i < 10; i++) practice.step({ ...idle, move: { x: 1, z: 0 } });
    return runner.x - x;
  };
  const dry = stride(-25);
  const wet = stride(-14.5);
  assert.ok(Math.abs(wet - dry / 2) < 0.05, `${wet} in the mire, ${dry} on dry ground`);
});
