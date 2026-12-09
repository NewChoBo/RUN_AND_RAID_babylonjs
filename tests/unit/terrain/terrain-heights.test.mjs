import assert from 'node:assert/strict';
import test from 'node:test';
import { loadHeroes } from '../../../src/game/heroes/hero-catalog.ts';
import { HeroPractice } from '../../../src/game/survivors/hero-practice.ts';
import { feetHeight } from '../../../src/game/combat/combat-floor.ts';
import { survivalSlimeFrame } from '../../../src/presentation/survivors/survival-actor-frame.ts';

await loadHeroes(['hammer', 'longshot']);
const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };

/** The proving ground with the player and one live dummy placed where a test needs them. */
function field(hero, at, dummyAt) {
  const practice = new HeroPractice(hero, 'terrain', 1);
  const ground = (p) => practice.terrain.groundAt(p.x, p.z);
  const [runner, dummy] = practice.match.combatants;
  Object.assign(runner, { ...at, floor: ground(at), rage: 100 });
  Object.assign(dummy, { ...dummyAt, floor: ground(dummyAt), trainingDummy: false });
  // The other dummies stand well away so that only `dummy` can be struck.
  for (const other of practice.match.combatants.slice(2))
    Object.assign(other, { x: 25, z: -25, floor: ground({ x: 25, z: -25 }) });
  return { practice, runner, dummy };
}
const damageTo = (practice, slot) =>
  practice.match.healthChanges.filter((change) => change.target === slot && change.amount < 0);
function play(practice, slot, ticks, each = () => {}) {
  const hits = [];
  for (let i = 0; i < ticks; i++) {
    practice.step(idle);
    each(i);
    hits.push(...damageTo(practice, slot).filter((hit) => hit.tick === practice.tick));
  }
  return hits;
}

test('a shot keeps the height it left at when its archer steps down', () => {
  for (const stepDown of [false, true]) {
    // From the 2.6 m ledge over the open ground to a dummy on the 1.6 m ledge.
    const { practice, runner } = field('longshot', { x: -8.8, z: 8 }, { x: -18, z: 8 });
    practice.step({ ...idle, skill: 'q', target: { x: -18, z: 8 } });
    let moved = false;
    const hits = play(practice, 1, 60, () => {
      if (stepDown && !moved && practice.match.projectiles.length) {
        Object.assign(runner, { x: -12, z: 8, floor: 0 });
        moved = true;
      }
    });
    assert.equal(moved, stepDown);
    assert.ok(hits.length > 0, `struck the dummy (stepped down: ${stepDown})`);
  }
});

test('a level shot passes over a body on the ground far below the ledge it left', () => {
  const above = field('longshot', { x: 5.5, z: 15 }, { x: 0, z: 15 });
  above.practice.step({ ...idle, skill: 'q', target: { x: 0, z: 15 } });
  assert.equal(play(above.practice, 1, 60).length, 0);
  // The same shot on level ground strikes.
  const level = field('longshot', { x: 8, z: -12 }, { x: 3, z: -12 });
  level.practice.step({ ...idle, skill: 'q', target: { x: 3, z: -12 } });
  assert.ok(play(level.practice, 1, 60).length > 0);
});

test('a ground area misses a body jumping clear of it', () => {
  for (const jumps of [false, true]) {
    const { practice, dummy } = field('hammer', { x: 1, z: 0 }, { x: 2, z: 0 });
    if (jumps) practice.match.jump(1);
    practice.step({ ...idle, skill: 'q', target: { x: 2, z: 0 } });
    let peak = 0;
    const hits = play(practice, 1, 30, () => (peak = Math.max(peak, feetHeight(dummy))));
    if (jumps) {
      assert.ok(peak > 1.2, `jumped ${peak} m`);
      assert.equal(hits.length, 0);
    } else assert.ok(hits.length > 0);
  }
});

test('a hit on a ledge marks its number at the height of the body struck', () => {
  const { practice } = field('hammer', { x: 7, z: 15 }, { x: 8, z: 15 });
  practice.step({ ...idle, skill: 'q', target: { x: 8, z: 15 } });
  const [hit] = play(practice, 1, 30);
  assert.ok(hit, 'struck the dummy');
  assert.equal(hit.elevation, 4.2);
});

test('a slime on a ledge is drawn standing on it', () => {
  const { combatView: view } = new HeroPractice('longshot', 'slime');
  const runner = { ...view.combatants[1], floor: 2.6 };
  const clips = { has: () => true, duration: () => 1 };
  const frame = survivalSlimeFrame(
    { tick: 4, actions: [], healthChanges: [] },
    runner,
    clips,
    { x: 1, z: 2 },
    0,
    true,
  );
  assert.equal(frame.position.y, 2.6);
});
