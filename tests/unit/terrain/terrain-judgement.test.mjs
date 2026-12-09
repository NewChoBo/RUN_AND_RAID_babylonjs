import assert from 'node:assert/strict';
import test from 'node:test';
import { loadHeroes } from '../../../src/game/heroes/hero-catalog.ts';
import { HeroPractice } from '../../../src/game/survivors/hero-practice.ts';
import { mapTerrain, terrainSkillGeometry } from '../../../src/game/combat/combat-terrain.ts';

await loadHeroes(['hammer', 'longshot']);
const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };

/** The proving ground with the hero and dummies placed on their ground; the rest far away. */
function field(hero, self, dummies) {
  const practice = new HeroPractice(hero, 'terrain', 1);
  const { match, terrain } = practice;
  const place = (runner, { x, z }) =>
    Object.assign(runner, { x, z, floor: terrain.groundAt(x, z), basic: 0 });
  place(match.combatants[0], self);
  match.combatants
    .slice(1)
    .forEach((dummy, index) => place(dummy, dummies[index] ?? { x: 25, z: -25 + 2 * index }));
  return { practice, match };
}
const struck = (match, slot) =>
  match.healthChanges.some((hit) => hit.target === slot && hit.from === 0 && hit.amount < 0);

test('a blow on the ground misses a dummy on a ledge above it and strikes one beside it', () => {
  // The 1.6 m ledge spans x -21 to -15 at z 8; both dummies stand 2.5 m from the hero.
  const { practice, match } = field('hammer', { x: -22, z: 8 }, [
    { x: -19.5, z: 8 },
    { x: -22, z: 10.5 },
  ]);
  practice.step({ ...idle, skill: 'q' });
  for (let i = 0; i < 20; i++) practice.step(idle);
  assert.equal(match.combatants[1].floor, 1.6);
  assert.ok(!struck(match, 1), 'the ledge dummy is out of reach');
  assert.ok(struck(match, 2), 'the dummy beside it is struck');
});

test('a sword does not reach a dummy on a ledge above the one who swings it', () => {
  const { practice, match } = field('hammer', { x: -21.8, z: 8 }, [{ x: -20.6, z: 8 }]);
  for (let i = 0; i < 60; i++) practice.step({ ...idle, auto: true });
  assert.ok(!struck(match, 1));
  // The same swing on level ground lands.
  const level = field('hammer', { x: -23, z: 8 }, [{ x: -21.8, z: 8 }]);
  for (let i = 0; i < 60; i++) level.practice.step({ ...idle, auto: true });
  assert.ok(struck(level.match, 1));
});

test('a wall hides a dummy behind it and stops the arrows shot at it', () => {
  // The wall spans x -4 to 4 at z 20.5 to 21.5, four metres tall.
  const behind = [{ x: 0, z: 24 }];
  let { practice, match } = field('longshot', { x: 0, z: 17 }, behind);
  for (let i = 0; i < 90; i++) practice.step({ ...idle, auto: true });
  assert.ok(!struck(match, 1), 'no basic shot at what it cannot see');
  ({ practice, match } = field('longshot', { x: 0, z: 17 }, behind));
  practice.step({ ...idle, skill: 'q', target: { x: 0, z: 24 } });
  for (let i = 0; i < 40; i++) practice.step(idle);
  assert.ok(!struck(match, 1), 'the volley breaks on the wall');
  // In the open on level ground, the same volley strikes.
  ({ practice, match } = field('longshot', { x: 13, z: 17 }, [{ x: 13, z: 24 }]));
  practice.step({ ...idle, skill: 'q', target: { x: 13, z: 24 } });
  for (let i = 0; i < 40; i++) practice.step(idle);
  assert.ok(struck(match, 1), 'past the wall the volley lands');
});

test('a leap or a placed skill cannot be aimed into a wall', () => {
  const { practice } = field('hammer', { x: 0, z: 17 }, []);
  const geometry = terrainSkillGeometry(
    mapTerrain(practice.terrain, { speed: 7, radius: 0.5 }),
    30,
  );
  assert.equal(geometry.canStandAt({ x: 0, z: 21 }), false);
  assert.equal(geometry.canStandAt({ x: 0, z: 18 }), true);
  assert.equal(geometry.canStandAt({ x: -18, z: 8 }), true, 'a ledge top is fine');
});
