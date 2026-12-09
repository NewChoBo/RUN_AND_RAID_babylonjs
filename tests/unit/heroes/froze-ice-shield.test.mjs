import assert from 'node:assert/strict';
import test from 'node:test';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { attackTiming } from '../../../src/content/combat/attack-timing.ts';
import { withoutRegeneration } from '../../support/regeneration.mjs';

function practice(rank = 1) {
  const match = new RaidMatch(['froze', 'longshot', 'flare', 'hammer'], () => 16 / 9, [
    { iceShieldRank: rank },
  ]);
  for (const r of match.combatants)
    Object.assign(r, { x: 0, z: -15, brake: 0.4, appliedBrake: 0.4, basic: 9999 });
  return withoutRegeneration(match);
}
function advance(match, tick) {
  while (match.tick < tick) match.step();
}
function blockFlare(match) {
  assert.ok(match.cast(0, 2));
  assert.ok(match.cast(2, 1));
  match.step();
}

test('Ice Blades deal six half-second hits around the moving caster and use the selected E rank', () => {
  for (const [rank, first, chilled] of [
    [1, 52, 60],
    [2, 66, 77],
    [3, 81, 94],
    [4, 96, 110],
  ]) {
    const match = practice(rank);
    const [froze, ally, enemy] = match.combatants;
    const hp = enemy.hp;
    blockFlare(match);
    const allyHealth = ally.hp;
    assert.equal(froze.cooldownDurations[2], (11 - rank) * 30);
    assert.equal(froze.heroView.iceBladesUntil, 91);
    assert.equal(froze.heroView.iceCrystals, 4);
    advance(match, 15);
    assert.equal(enemy.hp, hp);
    for (let i = 0; i < 6; i++) {
      advance(match, 16 + 15 * i);
      assert.equal(hp - enemy.hp, first + i * chilled);
    }
    assert.equal(ally.hp, allyHealth);
    assert.equal(match.healthChanges.findLast((hit) => hit.target === 2).visual, 'ice');
    advance(match, 107);
    assert.ok(!match.healthChanges.some((hit) => hit.tick > 91 && hit.from === 0));
  }
  const match = practice();
  const [froze, , flare, hammer] = match.combatants;
  blockFlare(match);
  flare.z = -12.5;
  hammer.z = -21.5;
  advance(match, 16);
  assert.equal(flare.hp, 898);
  assert.equal(hammer.hp, 1220);
  froze.z = -20;
  advance(match, 31);
  assert.equal(flare.hp, 898);
  assert.equal(hammer.hp, 1172);
});

test('basics and physical skills leave the guard up, expiry is silent, and a knockout ends the blades', () => {
  const match = practice();
  const [froze, , flare, hammer] = match.combatants;
  flare.z = -16;
  froze.basic = 9999;
  flare.basic = 0;
  assert.ok(match.cast(0, 2));
  assert.ok(match.cast(3, 0));
  advance(match, attackTiming.hammer.slamContact);
  assert.ok(froze.hp < froze.stats.hp && froze.heroView.guardUntil === 60);
  assert.equal(froze.heroView.iceBladesUntil, 0);
  advance(match, 59);
  assert.ok(match.cast(2, 1));
  match.step();
  assert.equal(froze.heroView.iceBladesUntil, 0);
  froze.cooldowns[2] = flare.cooldowns[1] = 0;
  blockFlare(match);
  assert.equal(froze.heroView.iceBladesUntil, 151);
  // The first block used the shield; the next eligible hit still lands in the same life.
  froze.hp = 1;
  flare.cooldowns[1] = 0;
  assert.ok(match.cast(2, 1));
  match.step();
  assert.ok(froze.respawn);
  assert.equal(froze.heroView.iceBladesUntil, 0);
  const hp = hammer.hp;
  hammer.x = 6;
  advance(match, 151);
  assert.equal(hammer.hp, hp);
});
