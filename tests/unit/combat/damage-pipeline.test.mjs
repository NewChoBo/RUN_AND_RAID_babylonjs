import assert from 'node:assert/strict';
import test from 'node:test';
import {
  damageAfterDefense,
  damageMultiplier,
  defenseAfterPenetration,
  defensePercentWithBonus,
  scaledDamage,
} from '#game/combat/damage/damage.ts';
import {
  applyStatEffects,
  defenseBreak,
  pruneStatEffects,
  statEffectTotals,
  sumStatChanges,
  vulnerability,
} from '#game/combat/stat-effects.ts';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { heroCatalog } from '../../../src/game/raid/heroes/hero-catalog.ts';

test('defense points halve a hit at 100, and broken defense raises it by the mirrored curve', () => {
  assert.equal(damageMultiplier(0), 1);
  assert.equal(damageMultiplier(100), 0.5);
  assert.equal(damageMultiplier(-100), 1.5);
  // However far defense is broken, a hit is never doubled.
  assert.ok(damageMultiplier(-1e9) < 2);
  // Grades given as percentages stay as they were without any bonus.
  assert.equal(damageAfterDefense(100, 34, 0, 0), 66);
  assert.equal(defensePercentWithBonus(34, 0), 34);
  // A grade of 34 % is about 51.5 points; breaking 60 of them leaves the target taking more.
  assert.ok(damageAfterDefense(100, 34, -60, 0) > 100);
  assert.ok(defensePercentWithBonus(34, -60) < 0);
});

test('penetration ignores a share of defense, then flat points, and never adds to broken defense', () => {
  assert.equal(defenseAfterPenetration(80, 25), 60);
  assert.equal(defenseAfterPenetration(80, 25, 10), 50);
  assert.equal(defenseAfterPenetration(80, 0, 200), 0);
  assert.equal(defenseAfterPenetration(-20, 50, 10), -20);
  assert.equal(defenseAfterPenetration(80, 150), 0);
  const plain = damageAfterDefense(100, 34, 0, 0);
  const pierced = damageAfterDefense(100, 34, 0, 40);
  const lethal = damageAfterDefense(100, 34, 0, 40, 10);
  assert.ok(plain < pierced && pierced < lethal && lethal <= 100);
});

test('damage percentages scale a hit and leave it untouched at zero', () => {
  assert.equal(scaledDamage(37, 0), 37);
  assert.equal(scaledDamage(40, 30), 52);
  assert.equal(scaledDamage(40, -20), 32);
  assert.equal(scaledDamage(40, -150), 0);
});

test('stat effects stack with their own timers, refresh together or keep only the newest', () => {
  const target = { statEffects: [] };
  const web = defenseBreak({ key: 'web', ticks: 90, armor: 10, magicResistance: 10 });
  applyStatEffects(target, [web], 0, 3, 30);
  applyStatEffects(target, [web], 30, 3, 30);
  assert.deepEqual(
    statEffectTotals(target, 60),
    sumStatChanges({ armor: -20, magicResistance: -20 }),
  );
  // The first web runs out on its own.
  assert.equal(statEffectTotals(target, 90).armor, -10);
  assert.equal(statEffectTotals(target, 120).armor, 0);
  pruneStatEffects(target, 120);
  assert.equal(target.statEffects.length, 0);

  const weak = { statEffects: [] };
  applyStatEffects(weak, [vulnerability({ ticks: 30, percent: 20 })], 0, 1, 30);
  applyStatEffects(weak, [vulnerability({ ticks: 30, percent: 10 })], 20, 1, 30);
  // One vulnerability at a time, the newest, timed from when it was given again.
  assert.equal(weak.statEffects.length, 1);
  assert.equal(statEffectTotals(weak, 45).damageTakenPercent, 10);
  assert.equal(statEffectTotals(weak, 50).damageTakenPercent, 0);

  const capped = { statEffects: [] };
  const shred = defenseBreak({
    key: 'shred',
    ticks: 60,
    armor: 5,
    maxStacks: 3,
    timing: 'refresh',
  });
  for (let tick = 0; tick < 50; tick += 10) applyStatEffects(capped, [shred], tick, 0, 30);
  // Three at most, all timed from the last application.
  assert.equal(statEffectTotals(capped, 99).armor, -15);
  assert.equal(statEffectTotals(capped, 100).armor, 0);
  // Ticks are authored at 30 Hz: at 60 Hz the same effect lasts twice as many ticks.
  const fast = { statEffects: [] };
  applyStatEffects(fast, [vulnerability({ ticks: 30, percent: 20 })], 0, 1, 60);
  assert.equal(fast.statEffects[0].until, 60);
});

function duel() {
  const match = new RaidMatch(['hammer', 'jade', 'flare', 'longshot']);
  for (const runner of match.combatants)
    Object.assign(runner, { basic: 999, brake: 0.4, appliedBrake: 0.4 });
  const [hammer, , flare] = match.combatants;
  Object.assign(hammer, { x: 0, z: -15 });
  Object.assign(flare, { x: 0, z: -13 });
  return { match, hammer, flare };
}

function slamDamage(prepare) {
  const { match, hammer, flare } = duel();
  prepare?.(flare, hammer, match);
  assert.ok(match.cast(hammer.slot, 0));
  while (!match.healthChanges.some((hit) => hit.target === flare.slot)) match.step();
  return match.healthChanges.find((hit) => hit.target === flare.slot);
}

test('a broken defense and a vulnerability raise a hit in a match, and death clears them', () => {
  const plain = slamDamage();
  const broken = slamDamage((flare, _hammer, match) =>
    applyStatEffects(
      flare,
      [defenseBreak({ key: 'test', ticks: 300, armor: 30 })],
      match.tick,
      0,
      30,
    ),
  );
  assert.equal(plain.beforeDefense, broken.beforeDefense);
  assert.ok(broken.afterDefense > plain.afterDefense);
  const weak = slamDamage((flare, _hammer, match) =>
    applyStatEffects(flare, [vulnerability({ ticks: 300, percent: 50 })], match.tick, 0, 30),
  );
  // Vulnerability works after defense: the hit through defense is the same, the loss is larger.
  assert.equal(weak.afterDefense, plain.afterDefense);
  assert.equal(-weak.amount, Math.round(plain.afterDefense * 1.5));
  const strong = slamDamage((_flare, hammer, match) =>
    applyStatEffects(
      hammer,
      [{ key: 'rage', ticks: 300, stats: { damageDealtPercent: 50 } }],
      match.tick,
      null,
      30,
    ),
  );
  assert.equal(strong.beforeDefense, Math.round(plain.beforeDefense * 1.5));

  const { match, hammer, flare } = duel();
  applyStatEffects(flare, [vulnerability({ ticks: 900, percent: 50 })], match.tick, 0, 30);
  flare.hp = 1;
  assert.ok(match.cast(hammer.slot, 0));
  while (!flare.respawn) match.step();
  assert.deepEqual(flare.statEffects, []);
});

test("Freesia's web leaves its defense break as a stat effect on whoever it catches", () => {
  const freesia = new RaidMatch(['freesia', 'hammer', 'flare', 'longshot']);
  for (const runner of freesia.combatants) Object.assign(runner, { basic: 999 });
  const [caster, , victim] = freesia.combatants;
  Object.assign(caster, { x: 0, z: -15, rage: 100 });
  Object.assign(victim, { x: 0, z: -9 });
  assert.ok(freesia.cast(0, 3, { x: 0, z: -9 }));
  for (let tick = 0; tick < 120 && !statEffectTotals(victim, freesia.tick).armor; tick++)
    freesia.step();
  const totals = statEffectTotals(victim, freesia.tick);
  assert.equal(totals.armor, -10);
  assert.equal(totals.magicResistance, -10);
  assert.deepEqual(
    victim.statEffects.map(({ key, source }) => [key, source]),
    [['freesia:web', 0]],
  );
});

test('target bonuses: Drizz hits what is in the air 10% harder, Hof skills give the wagon half', () => {
  const hitOn = (airborne) => {
    const match = new RaidMatch(['drizz', 'jade', 'flare', 'longshot']);
    for (const runner of match.combatants) Object.assign(runner, { basic: 999 });
    const [drizz, , flare] = match.combatants;
    Object.assign(drizz, { x: 0, z: -15, basic: 0 });
    Object.assign(flare, { x: 0, z: -14 });
    if (airborne) Object.assign(flare, { jumping: 20, launchDuration: 20 });
    while (!match.healthChanges.some((hit) => hit.target === flare.slot) && match.tick < 60)
      match.step();
    return match.healthChanges.find((hit) => hit.target === flare.slot);
  };
  const grounded = hitOn(false);
  const lifted = hitOn(true);
  assert.ok(grounded && lifted);
  assert.equal(lifted.beforeDefense, Math.round(grounded.beforeDefense * 1.1));

  // Hof's skills give the wagon half, as his own rule used to compute.
  const hof = heroCatalog.hof.create().events;
  assert.deepEqual(hof.targetDamage, [{ percent: -50, hits: 'skills', target: 'objective' }]);
});
