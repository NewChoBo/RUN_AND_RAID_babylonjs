import assert from 'node:assert/strict';
import test from 'node:test';
import { RaidMatch } from '../../src/game/raid/raid-match.ts';

function practice(rank = 1, version = 42) {
  const match = new RaidMatch(
    ['froze', 'longshot', 'flare', 'hammer'],
    () => 16 / 9,
    [{ iceShieldRank: rank }],
    version,
  );
  for (const r of match.runners)
    Object.assign(r, { x: 0, z: -15, brake: 0.4, appliedBrake: 0.4, basic: 9999 });
  return match;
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
    [1, 6, 7],
    [2, 8, 9],
    [3, 9, 11],
    [4, 11, 13],
  ]) {
    const match = practice(rank);
    const [froze, ally, enemy] = match.runners;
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
  const [froze, , flare, hammer] = match.runners;
  blockFlare(match);
  flare.z = -10;
  hammer.z = -21.5;
  advance(match, 16);
  assert.equal(flare.hp, 99);
  assert.equal(hammer.hp, 140);
  froze.z = -20;
  advance(match, 31);
  assert.equal(flare.hp, 99);
  assert.equal(hammer.hp, 135);
});

test('basics and physical skills leave the guard up, expiry is silent, and a knockout ends the blades', () => {
  const match = practice();
  const [froze, , flare, hammer] = match.runners;
  flare.z = -16;
  froze.basic = 9999;
  flare.basic = 0;
  assert.ok(match.cast(0, 2));
  assert.ok(match.cast(3, 0));
  match.step();
  assert.ok(froze.hp < 115 && froze.heroView.guardUntil === 60);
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

test('actual boss lightning triggers the counter and prevents both damage and stun beginning in v42', () => {
  for (const version of [41, 42]) {
    const match = practice(1, version);
    const [froze] = match.runners;
    froze.z = 6;
    advance(match, 60);
    assert.ok(match.cast(0, 2));
    const hp = froze.hp;
    while (froze.hp === hp && !froze.heroView.iceBladesUntil && match.tick < 120) match.step();
    assert.ok(match.tick < 120);
    if (version === 41) {
      assert.ok(froze.hp < hp && froze.stunned > 0);
      assert.equal(froze.heroView.iceBladesUntil, 0);
    } else {
      assert.equal(froze.hp, hp);
      assert.equal(froze.stunned, 0);
      assert.equal(froze.heroView.iceBladesUntil, match.tick + 90);
    }
  }
});
