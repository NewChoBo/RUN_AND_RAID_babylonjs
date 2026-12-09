import assert from 'node:assert/strict';
import test from 'node:test';
import { areaReaches } from '../../../src/game/combat/area-reach.ts';
import { combatantHeight } from '../../../src/game/combat/combatant-height.ts';
import { loadHeroes } from '../../../src/game/heroes/hero-catalog.ts';
import { HeroPractice } from '../../../src/game/survivors/hero-practice.ts';

await loadHeroes(['hammer']);
const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };
/** The hero standing on a floor `floor` high. */
function standing(floor = 0) {
  const practice = new HeroPractice('hammer', 'slime');
  return Object.assign(practice.combatant, { floor });
}
/** The hero near the top of a jump from a floor `floor` high. */
function flying(floor = 0) {
  const practice = new HeroPractice('hammer', 'slime');
  practice.step({ ...idle, jump: true });
  for (let i = 0; i < 12; i++) practice.step(idle);
  assert.ok(combatantHeight(practice.combatant) > 2.2, 'high in its jump');
  return Object.assign(practice.combatant, { floor });
}

test('a burst meets bodies near the ground at its centre, not on a ledge or high in the air', () => {
  assert.equal(areaReaches('burst', standing(), 0), true);
  assert.equal(areaReaches('burst', standing(3.5), 0), false, 'a ledge above');
  assert.equal(areaReaches('burst', flying(), 0), false, 'jumping clear');
  assert.equal(areaReaches('burst', flying(), undefined), true, 'flat ground keeps no heights');
});

test('lightning from the sky meets everything in its column', () => {
  for (const body of [standing(), standing(6), flying(3.5)])
    assert.equal(areaReaches('sky', body, 0), true);
});

test('what rises from the ground meets bodies on any ground unless they jump high', () => {
  assert.equal(areaReaches('rise', standing(3.5), 0), true, 'it rises on the ledge too');
  assert.equal(areaReaches('rise', flying(), 0), false);
});

test('what runs along the ground meets only bodies touching it on its own level', () => {
  assert.equal(areaReaches('floor', standing(0.3), 0), true, 'within a step');
  assert.equal(areaReaches('floor', standing(1), 0), false, 'up a ledge');
  assert.equal(areaReaches('floor', flying(), 0), false, 'jumped over it');
  assert.equal(areaReaches('floor', flying(), undefined), false);
});
