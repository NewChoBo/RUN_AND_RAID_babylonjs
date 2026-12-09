import assert from 'node:assert/strict';
import test from 'node:test';
import { visibleSlots } from '#game/vision/vision.ts';
import { buildTerrain } from '#game/terrain/build-terrain.ts';
import { provingGround } from '#content/terrain/proving-ground.ts';
import { loadHeroes } from '../../../src/game/heroes/hero-catalog.ts';
import { HeroPractice } from '../../../src/game/session/hero-practice.ts';
import { survivalRunField } from '../../../src/game/survivors/survival-practice.ts';

const body = (slot, team, x, z, extra = {}) => ({
  slot,
  team,
  x,
  z,
  floor: 0,
  respawn: 0,
  ...extra,
});

test('a side sees its own, and others only within reach of one of its bodies', () => {
  const combatants = [
    body(0, 0, 0, 0),
    body(1, 0, 30, 0),
    body(2, 1, 10, 0),
    body(3, 1, 0, 20),
    body(4, 1, 33, 0),
    body(5, 1, 5, 0, { respawn: 40 }),
  ];
  const seen = visibleSlots(combatants, 0, { radius: 12 });
  assert.deepEqual([...seen].sort(), [0, 1, 2, 4]);
});

test('walls hide what stands behind them, open ground and ledge tops do not', () => {
  const map = buildTerrain(provingGround);
  const seenFrom = (x, z, target) =>
    visibleSlots(
      [
        { ...body(0, 0, x, z), floor: map.groundAt(x, z) },
        { ...body(1, 1, target.x, target.z), floor: map.groundAt(target.x, target.z) },
      ],
      0,
      { radius: 14 },
      map.rayBlocked,
    ).has(1);
  // The wall spans x -4 to 4 at z 20.5 to 21.5, four metres tall.
  assert.equal(seenFrom(0, 17, { x: 0, z: 24 }), false);
  assert.equal(seenFrom(-10, 17, { x: -10, z: 24 }), true);
  // A dummy on the 2.6 m ledge is seen from its foot and from afar where nothing is between.
  assert.equal(seenFrom(-6, 0, { x: -6, z: 8 }), true);
});

test('practice fields offer a fog switched off at the start; a run offers none', async () => {
  await loadHeroes(['hammer']);
  for (const encounter of ['terrain', 'slime']) {
    const practice = new HeroPractice('hammer', encounter);
    assert.deepEqual(practice.fieldVision, { radius: 9 });
    assert.equal(practice.vision, undefined);
  }
  const run = survivalRunField('hammer');
  assert.equal(run.fieldVision, undefined);
  assert.equal(run.vision, undefined);
});
