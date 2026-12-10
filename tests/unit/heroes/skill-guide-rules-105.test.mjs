import assert from 'node:assert/strict';
import test from 'node:test';
import { withoutRegeneration } from '../../support/regeneration.mjs';
import { championDamage, heroDefensePercent } from '../../../src/content/combat/hero-defenses.ts';
import {
  damageAfterDefense,
  defensePercentWithBonus,
} from '../../../src/game/combat/damage/damage.ts';
import { locomotionSpeedScale } from '../../../src/game/combat/combat-terrain.ts';
import { heroRegeneration } from '../../../src/content/combat/regeneration.ts';
import { HEROES } from '../../../src/game/heroes/hero-catalog.ts';
import { hammerTuning } from '../../../src/game/heroes/hammer/tuning.ts';
import { hofTuning } from '../../../src/game/heroes/hof/tuning.ts';
import { fullMoon, fullMoonDashMetres } from '../../../src/game/heroes/kaiken/tuning.ts';
import { chainSlash, counterRadius } from '../../../src/game/heroes/rildin/tuning.ts';
import { RaidMatch, RAID_HZ } from '../../../src/game/raid/raid-match.ts';
import { isSupportedRaidTickRate } from '../../../src/game/raid/raid-rules.ts';

// Rules 105: the skills follow the official guides and the notices dated after them
// (docs/original/SKILL-EVIDENCE.md). A guide's "범위 Nm" is a diameter.

function arena(heroes, loadouts = [], options) {
  const match = withoutRegeneration(new RaidMatch(heroes, undefined, loadouts, undefined, options));
  for (const r of match.combatants)
    Object.assign(r, { basic: 100000, x: 0, z: 0, brake: 0.4, appliedBrake: 0.4 });
  return match;
}
function advance(match, ticks) {
  for (let i = 0; i < ticks; i++) match.step();
}

test('Kali W goes out 2.5 seconds after it is armed when no basic attack has landed', () => {
  for (const tickRate of [30, 60].filter(isSupportedRaidTickRate)) {
    const match = arena(['kali', 'jade', 'rend', 'hammer'], [], { tickRate });
    const [kali] = match.combatants;
    assert.ok(match.cast(0, 1));
    advance(match, 2.5 * tickRate - 1);
    assert.equal(kali.heroView.poisonArmed, true, `armed until 2.5 s at ${tickRate} Hz`);
    match.step();
    assert.equal(kali.heroView.poisonArmed, false, `gone at 2.5 s at ${tickRate} Hz`);
    // A basic attack after the window carries no poison.
    const [, , enemy] = match.combatants;
    Object.assign(enemy, { x: kali.x, z: kali.z + 1 });
    kali.basic = 0;
    match.step();
    const basic = match.actions.findLast((cue) => cue.slot === 0 && cue.skill === 'basic');
    assert.ok(basic);
    advance(match, basic.releaseTick - match.tick + 1);
    assert.equal(kali.heroView.poison, null);
  }
});

test('Kali W that lands inside the window poisons its target', () => {
  const match = arena(['kali', 'jade', 'rend', 'hammer']);
  const [kali, , enemy, other] = match.combatants;
  Object.assign(enemy, { x: kali.x, z: kali.z + 1 });
  Object.assign(other, { x: 8, z: -20 });
  assert.ok(match.cast(0, 1));
  advance(match, 2 * RAID_HZ);
  kali.basic = 0;
  match.step();
  const basic = match.actions.findLast((cue) => cue.slot === 0 && cue.skill === 'basic');
  advance(match, basic.releaseTick - match.tick);
  assert.ok(match.tick < 2.5 * RAID_HZ + 1);
  assert.equal(kali.heroView.poisonArmed, false);
  assert.equal(kali.heroView.poison?.target, enemy.slot);
});

test('a defense raised by a share of itself scales the grade and the points added to it', () => {
  // Grade 42% is 72.41 points; +5% of them is 76.03 points.
  const rating = (100 * 42) / 58;
  assert.equal(damageAfterDefense(1000, 42, 0, 0, 0, 5), Math.round(1e5 / (100 + rating * 1.05)));
  assert.equal(
    damageAfterDefense(1000, 42, 20, 0, 0, 5),
    Math.round(1e5 / (100 + (rating + 20) * 1.05)),
  );
  assert.equal(damageAfterDefense(1000, 42, 0, 0, 0, 0), 580);
  // A broken defense is not deepened, and penetration works on the raised defense.
  assert.equal(damageAfterDefense(1000, 42, -100, 0, 0, 5), damageAfterDefense(1000, 42, -100, 0));
  assert.equal(
    damageAfterDefense(1000, 42, 0, 50, 0, 5),
    Math.round(1e5 / (100 + rating * 1.05 * 0.5)),
  );
  assert.ok(defensePercentWithBonus(42, 0, 5) > 42);
  assert.equal(defensePercentWithBonus(42, 0, 0), 42);
});

test('Magnus in the shield stance has 5% more armor and magic resistance, gear included', () => {
  for (const damageType of ['physical', 'magic']) {
    const raised = { armorPercent: 5, magicResistancePercent: 5 };
    const geared = { armor: 30, magicResistance: 30 };
    assert.ok(
      heroDefensePercent('magnus', damageType, raised) > heroDefensePercent('magnus', damageType),
    );
    assert.ok(
      championDamage('magnus', damageType, 1000, { ...geared, ...raised }) <
        championDamage('magnus', damageType, 1000, geared),
    );
  }
  // In a match: the same basic attack does less to Magnus once he raises the shield, by the
  // defense alone. The old rule took a flat 20% off after defense.
  const hit = (shield, gear) => {
    const match = arena(['magnus', 'jade', 'rend', 'hammer']);
    const [magnus, ally, enemy, other] = match.combatants;
    Object.assign(ally, { x: -8, z: -20 });
    Object.assign(other, { x: 8, z: -20 });
    if (gear) magnus.modifiers = { ...magnus.modifiers, armor: gear };
    if (shield) {
      assert.ok(match.cast(0, 3));
      advance(match, 3 * RAID_HZ);
      assert.equal(magnus.heroView.shieldMode, true);
      assert.equal(magnus.barrier, null);
    }
    Object.assign(enemy, { x: magnus.x, z: magnus.z - 1 });
    const hp = magnus.hp;
    enemy.basic = 0;
    match.step();
    const basic = match.actions.findLast((cue) => cue.slot === 2 && cue.skill === 'basic');
    advance(match, basic.releaseTick - match.tick + 1);
    return hp - magnus.hp;
  };
  const basic = HEROES.rend.basicAttack;
  for (const gear of [0, 30]) {
    const flat = { armor: gear };
    assert.equal(hit(false, gear), championDamage('magnus', 'physical', basic, flat));
    assert.equal(
      hit(true, gear),
      championDamage('magnus', 'physical', basic, { ...flat, armorPercent: 5 }),
    );
  }
});

test('Swift E quickens basic attacks by its rank: 60/75/90/105% within a metre', () => {
  const interval = (rank, gap) => {
    const match = arena(['swift', 'rime', 'rildin', 'rime'], [{ ranks: [1, 1, rank] }]);
    const [swift, , target, other] = match.combatants;
    Object.assign(target, { x: 0, z: 7 });
    Object.assign(other, { x: 8, z: -20 });
    assert.ok(match.cast(0, 2, 2));
    while (swift.heroView.quarry === null) match.step();
    Object.assign(target, { x: swift.x, z: swift.z + gap });
    swift.basic = 0;
    match.step();
    return swift.basic;
  };
  const { cooldown } = HEROES.swift;
  const intervals = [1, 2, 3, 4].map((rank) => ({
    near: interval(rank, 1),
    far: interval(rank, 3),
  }));
  for (const [index, peak] of [60, 75, 90, 105].entries()) {
    const { near, far } = intervals[index];
    assert.equal(near, Math.ceil(cooldown / (1 + peak / 100)), `rank ${index + 1} at 1 m`);
    // Each metre further loses a tenth of the peak: 6/7.5/9/10.5%.
    assert.equal(far, Math.ceil(cooldown / (1 + (0.8 * peak) / 100)), `rank ${index + 1} at 3 m`);
  }
  assert.ok(intervals[0].near > intervals[3].near);
});

test('Jade W speeds the orb carrier by its rank: 20/25/30/35% for a second', () => {
  for (const [index, percent] of [20, 25, 30, 35].entries()) {
    const match = arena(['jade', 'hammer', 'rend', 'bastion'], [{ ranks: [1, index + 1, 1] }]);
    const [jade, carrier] = match.combatants;
    assert.ok(match.cast(0, 0, 1));
    assert.ok(match.cast(0, 1));
    match.step();
    assert.equal(carrier.hastePercent, percent);
    assert.ok(Math.abs(locomotionSpeedScale(carrier) - (1 + percent / 100)) < 1e-12);
    assert.equal(locomotionSpeedScale(jade), 1);
    advance(match, RAID_HZ);
    assert.equal(carrier.hasteTicks, 0);
    assert.equal(locomotionSpeedScale(carrier), 1);
  }
});

test('Theresa Q restores the full amount to herself and half to allies at every rank', () => {
  for (const [index, amount] of [125, 150, 175, 200].entries()) {
    const match = arena(['theresa', 'hammer', 'rend', 'bastion'], [{ ranks: [index + 1, 1, 1] }]);
    const [theresa, ally] = match.combatants;
    theresa.hp = ally.hp = 20;
    Object.assign(ally, { x: 2.9, z: 0 });
    assert.ok(match.cast(0, 0));
    match.step();
    assert.deepEqual([theresa.hp, ally.hp], [20 + amount, 20 + Math.round(amount / 2)]);
  }
});

test('Hammer E reaches 3 metres, half the guide’s 6 m', () => {
  assert.equal(hammerTuning.e.radiusMetres, 3);
  const match = arena(['hammer', 'jade', 'rend', 'kali']);
  const [, , inside, outside] = match.combatants;
  Object.assign(inside, { x: 2.99, z: 0 });
  Object.assign(outside, { x: -3.05, z: 0 });
  const hp = [inside.hp, outside.hp];
  assert.equal(match.skillRange(0, 2).radius, 3);
  assert.ok(match.cast(0, 2));
  advance(match, 16);
  assert.equal(hp[0] - inside.hp, championDamage(inside.hero, 'physical', 28));
  assert.equal(outside.hp, hp[1]);
});

test('Alice’s passive is the regeneration aura alone: no heal arrives every 12 seconds', () => {
  const match = arena(['alice', 'hammer', 'rend', 'kali']);
  const [alice, ally] = match.combatants;
  ally.hp = 500;
  Object.assign(ally, { x: alice.x + 1, z: alice.z });
  // Two of the old 12-second marks pass. Only the boss's lightning changes the ally's health.
  for (let tick = 0; tick < 25 * RAID_HZ; tick++) {
    const before = ally.hp;
    match.step();
    assert.ok(ally.hp <= before, `no heal on tick ${match.tick}`);
  }
  assert.deepEqual(heroRegeneration('alice').aura, { share: 0.75, radius: 5 });
});

test('Hof’s turrets reach half their guide diameter and are placed within 6 m', () => {
  assert.deepEqual(
    hofTuning.turrets.map((turret) => turret.rangeMetres),
    [10, 8, 7],
  );
  assert.equal(hofTuning.placement.rangeMetres, 6);
  for (const [gap, fires] of [
    [9.5, true],
    [10.5, false],
  ]) {
    const match = arena(['hof', 'jade', 'rend', 'kali']);
    const [hof, , enemy, other] = match.combatants;
    // Far enough behind the wagon that the rival is the only thing the gun can reach.
    Object.assign(hof, { x: 0, z: -14 });
    Object.assign(other, { x: 0, z: -40 });
    Object.assign(enemy, { x: 0, z: -11 + gap });
    const hp = enemy.hp;
    assert.ok(match.cast(0, 0, { x: hof.x, z: hof.z + 3 }));
    for (let i = 0; i < 3 * RAID_HZ; i++) {
      // Hold the rival at its distance from the turret, which stays on the road.
      const turret = hof.heroView.characterState.turrets[0];
      if (turret) Object.assign(enemy, { x: turret.x, z: turret.z + gap });
      match.step();
    }
    assert.equal(enemy.hp < hp, fires, `a rival ${gap} m from the gun`);
  }
});

test('Rildin’s slash and counter reach 2.5 m, and the unbound sword adds 1.5 m', () => {
  const match = new RaidMatch(['rildin', 'jade', 'rend', 'kali']);
  const [rildin] = match.combatants;
  assert.equal(match.previewSkill(0, 0, null).radius, 2.5);
  assert.equal(chainSlash.reach, 2.5);
  assert.equal(counterRadius, 2.5);
  rildin.rage = 100;
  assert.ok(match.cast(0, 3));
  assert.equal(match.previewSkill(0, 0, null).radius, 4);
});

test('Jade R bursts 0.6 m around the orb and keeps its five 8 m beams', () => {
  const match = arena(['jade', 'hammer', 'rend', 'bastion']);
  const [jade, , inside, outside] = match.combatants;
  Object.assign(jade, { x: 0, z: 0 });
  assert.equal(match.skillRange(0, 3).radius, 0.6);
  jade.rage = 100;
  assert.ok(match.cast(0, 3));
  const { lines } = match.actions.at(-1);
  assert.equal(lines.length, 5);
  for (const { from, to } of lines)
    assert.ok(Math.abs(Math.hypot(to.x - from.x, to.z - from.z) - 8) < 1e-9);
  assert.ok(inside && outside);
});

test('Kaiken E dashes at 12.5 m/s for the 0.6 s seen in footage and spins 2.5 m', () => {
  assert.equal(fullMoonDashMetres, 7.5);
  assert.equal(fullMoon.dashMetresPerSecond * fullMoon.dashSeconds, 7.5);
  assert.equal(fullMoon.radius, 2.5);
  for (const tickRate of [30, 60].filter(isSupportedRaidTickRate)) {
    const match = arena(['kaiken', 'jade', 'rend', 'kali'], [], { tickRate });
    const [kaiken] = match.combatants;
    Object.assign(kaiken, { x: 0, z: -10 });
    assert.ok(match.cast(0, 2));
    assert.deepEqual(kaiken.dash.to, { x: 0, z: -2.5 });
    assert.equal(kaiken.dash.ticks, 0.6 * tickRate);
    advance(match, 0.6 * tickRate);
    assert.equal(kaiken.dash, null);
  }
});
