import assert from 'node:assert/strict';
import { withoutRegeneration } from '../../support/regeneration.mjs';
import test from 'node:test';
import { championDamage } from '../../../src/content/combat/hero-defenses.ts';
import {
  lightningAffinity,
  ultimateGatherTicks,
  ultimateSpreadTicks,
} from '../../../src/game/heroes/jade/tuning.ts';
import { raidSkillCooldown } from '../../../src/game/raid/heroes/hero-catalog.ts';
import { originalCooldownSeconds } from '../../../src/content/combat/hero-cooldowns.ts';
import { HEROES } from '../../../src/game/heroes/hero-catalog.ts';
import { RaidMatch, ROUND_TICKS, RAID_HZ } from '../../../src/game/raid/raid-match.ts';
import { practiceRoster, applyPick } from '../../../src/game/raid/session/raid-draft.ts';
import { RaidSimulation } from '../../../src/game/raid/session/raid-simulation.ts';
import { wagonContact } from '../../../src/game/raid/arena/wagon.ts';
import { driveRaidBots } from '../../../src/game/raid/bots/raid-bots.ts';
import {
  HERO_IDS,
  ORIGINAL_HERO_IDS,
  borrowedKits,
  isOriginalHero,
} from '../../../src/game/heroes/hero-id.ts';
import { advance } from '../../support/match.mjs';

function arena(hero, rival = 'abyss') {
  const match = new RaidMatch([hero, 'jade', rival, 'longshot']);
  for (const r of match.combatants)
    Object.assign(r, { basic: 10000, x: 0, z: 0, brake: 0.4, appliedBrake: 0.4 });
  match.combatants[2].z = 4;
  match.combatants[3].x = 6;
  return match;
}

test('Ignite follows its target for four one-second ticks and another skill adds one tick', () => {
  for (const extended of [false, true]) {
    const m = withoutRegeneration(arena('flare')),
      target = m.combatants[2];
    const initial = target.hp;
    assert.ok(m.cast(0, 2, 2));
    assert.equal(m.combatants[0].cooldowns[2], 12 * RAID_HZ);
    // Flame Burst reaches 3 m, so the target stands inside it for the cast.
    target.z = 2;
    if (extended) assert.ok(m.cast(0, 1));
    Object.assign(target, { x: 6, z: 4 });
    advance(m, 29);
    const burn = championDamage(target.hero, 'magic', 41);
    const before = initial - (extended ? championDamage(target.hero, 'magic', 105) : 0);
    assert.equal(target.hp, before);
    m.step();
    assert.equal(target.hp, before - burn);
    advance(m, 90);
    assert.equal(target.hp, before - 4 * burn);
    assert.equal(m.combatants[0].afflictions.length, Number(extended));
    advance(m, 30);
    assert.equal(target.hp, before - (extended ? 5 : 4) * burn);
    assert.equal(m.combatants[0].afflictions.length, 0);
  }
});

test('Fireball explodes on collision and Flame Burst protects against control for fifteen ticks', () => {
  const m = arena('flare', 'alice');
  const [caster, , primary, nearby] = m.combatants;
  nearby.x = 1.2;
  nearby.z = primary.z;
  const hp = [primary.hp, nearby.hp];
  assert.ok(m.cast(0, 0, { dx: 0, dz: 1 }));
  advance(m, m.actions.at(-1).releaseTick + 8);
  assert.deepEqual(
    [primary.hp, nearby.hp],
    [
      hp[0] - championDamage(primary.hero, 'magic', 110),
      hp[1] - championDamage(nearby.hero, 'magic', 110),
    ],
  );
  assert.ok(primary.slowed && nearby.slowed);
  assert.ok(m.cast(0, 1));
  assert.ok(m.cast(2, 1, 0));
  m.step();
  assert.equal(caster.silenced, 0);
  advance(m, 15);
  primary.cooldowns[1] = 0;
  assert.ok(m.cast(2, 1, 0));
  m.step();
  assert.equal(caster.silenced, 15);
});

test('Longshot R pierces every enemy on its line and halves for each one passed', () => {
  for (const aimed of [2, 3]) {
    const m = arena('longshot');
    const [caster, , first, second] = m.combatants;
    caster.x = first.x = second.x = 2.8;
    first.z = 3;
    second.z = 7;
    const hp = [first.hp, second.hp];
    caster.rage = 100;
    assert.ok(m.cast(0, 3, aimed));
    advance(m, 45);
    // The nearer body takes the full arrow whichever one was aimed at; the next takes half.
    assert.equal(hp[0] - first.hp, championDamage(first.hero, 'physical', 400));
    assert.equal(hp[1] - second.hp, championDamage(second.hero, 'physical', 200));
  }
});

test('Longshot R leaves bodies off its line alone', () => {
  const m = arena('longshot');
  const [caster, , aimed, aside] = m.combatants;
  caster.x = aimed.x = 2.8;
  aimed.z = 3;
  Object.assign(aside, { x: 6, z: 7 });
  const hp = aside.hp;
  caster.rage = 100;
  assert.ok(m.cast(0, 3, aimed.slot));
  advance(m, 45);
  assert.equal(aside.hp, hp);
});

test('chart grades control starting health, unmodified basic damage and ticks between hits', () => {
  for (const [hero, hp, basic, interval] of [
    ['flare', 970, 48, 36],
    ['kali', 1030, 104, 32],
    ['kaiken', 1000, 131, 32],
    ['hammer', 1260, 133, 34],
    ['alice', 980, 104, 36],
    ['swift', 1220, 131, 34],
    ['rildin', 1190, 131, 34],
    ['magnus', 1430, 157, 36],
    ['silurian', 1220, 131, 34],
    ['bird', 990, 104, 32],
  ]) {
    const match = new RaidMatch([hero, 'rend', 'bastion', 'rime']);
    const runner = match.combatants[0];
    for (const other of match.combatants.slice(1)) other.basic = 1000;
    Object.assign(runner, { x: 0, z: 8 });
    assert.equal(runner.hp, hp, hero);
    match.step();
    assert.equal(runner.basic, interval, hero);
    const first = match.actions.at(-1);
    if (first.projectile) assert.equal(match.damage[0], 0, hero);
    while (match.damage[0] === 0 && match.tick < interval) match.step();
    assert.equal(match.damage[0], Math.round(basic * 0.905), hero);
    advance(match, first.tick + interval - 1 - match.tick);
    assert.equal(match.damage[0], Math.round(basic * 0.905), hero);
    match.step();
    assert.equal(match.actions.at(-1).tick, first.tick + interval, hero);
    while (match.damage[0] === Math.round(basic * 0.905) && match.tick < first.tick + 2 * interval)
      match.step();
    assert.equal(match.damage[0], Math.round(basic * 0.905) * 2, hero);
  }
});

test('Drizz pulls a rival, launches them, lands from his own jump and punches through a shield', () => {
  const m = arena('drizz');
  const [r, , enemy] = m.combatants;
  assert.ok(m.cast(0, 0, { dx: 0, dz: 1 }));
  advance(m, m.actions.at(-1).releaseTick + 8);
  assert.equal(enemy.silenced, 0);
  assert.ok(Math.hypot(enemy.x - r.x, enemy.z - r.z) <= 1.01);
  assert.ok(m.cast(0, 1));
  m.step();
  assert.ok(enemy.jumping > 0 && enemy.launchDuration > 0);
  assert.equal(m.cast(0, 2), false);
  assert.ok(m.jump(0));
  assert.ok(m.cast(0, 2));
  assert.equal(r.jumping, 0);
  m.step();
  assert.ok(enemy.slowed > 0);
  const n = arena('drizz');
  const target = n.combatants[2];
  target.shield = 75;
  n.combatants[0].rage = 100;
  assert.equal(n.cast(0, 3, 2), false);
  assert.ok(n.cast(0, 3, { dx: 0, dz: 1 }));
  assert.equal(n.combatants[0].dash, null);
  advance(n, n.actions.at(-1).releaseTick + 13);
  assert.equal(HEROES.abyss.hp - target.hp, championDamage(target.hero, 'physical', 370));
});

test('Alice can heal or ward herself and her partner, silence or slow enemies, and repel grounded targets', () => {
  const m = arena('alice', 'bastion');
  const [r, ally, enemy] = m.combatants;
  ally.hp -= 348;
  assert.ok(m.cast(0, 1, 1));
  assert.equal(ally.hp, HEROES.jade.hp - 238);
  assert.ok(m.cast(0, 2, 1));
  assert.equal(ally.barrier.amount, 110);
  enemy.rage = 100;
  assert.ok(m.cast(2, 3, 1));
  m.step();
  assert.equal(ally.barrier, null);
  const overflow = championDamage(ally.hero, 'unconfirmed', HEROES.bastion.power * 7) - 110;
  assert.equal(ally.hp, HEROES.jade.hp - 238 - overflow);
  r.cooldowns[1] = r.cooldowns[2] = 0;
  assert.ok(m.cast(0, 1, 2));
  assert.ok(m.cast(0, 2, 2));
  m.step();
  assert.ok(enemy.silenced && enemy.slowed);
  // Holy Light reaches 3 m.
  enemy.z = 2.9;
  assert.ok(m.cast(0, 0));
  m.step();
  assert.ok(enemy.z > 5);
  const n = arena('alice');
  n.combatants[2].z = 2.9;
  n.combatants[2].jumping = 12;
  assert.ok(n.cast(0, 0));
  n.step();
  assert.equal(n.combatants[2].hp, HEROES.abyss.hp);
  n.combatants[0].hp -= 348;
  assert.ok(n.cast(0, 1, 0));
  assert.equal(n.combatants[0].hp, HEROES.alice.hp - 238);
});

test('Holy Orb follows Alice for five pulses, healing allies and resisting control until it ends', () => {
  const m = arena('alice', 'alice');
  const [r, ally, enemy] = m.combatants;
  r.rage = 100;
  ally.hp = 5;
  ally.x = 4;
  enemy.x = 3;
  enemy.z = -25;
  // Count the orb's heals, not the ally's health: a hero at rest also recovers quietly.
  let healed = 0;
  const step = (ticks) => {
    for (let i = 0; i < ticks; i++) {
      m.step();
      for (const change of m.healthChanges)
        if (change.tick === m.tick && change.target === ally.slot && change.amount > 0)
          healed += change.amount;
    }
  };
  assert.ok(m.cast(0, 3));
  assert.equal(m.jump(0), false);
  step(RAID_HZ);
  assert.equal(healed, 85);
  enemy.z = r.z + 1;
  assert.ok(m.cast(2, 1, 0));
  step(1);
  assert.equal(r.silenced, 0);
  const before = enemy.hp;
  step(4 * RAID_HZ - 1);
  assert.equal(healed, 425);
  assert.equal(before - enemy.hp, 4 * championDamage(enemy.hero, 'magic', 75));
  assert.ok(m.jump(0));
  step(RAID_HZ);
  assert.equal(healed, 425, 'the orb has ended');
});

test('Alice bot prioritizes a wounded partner', () => {
  const m = withoutRegeneration(arena('alice'));
  m.combatants[1].hp = 35;
  advance(m, 32);
  driveRaidBots(
    m,
    (slot, action, payload) => {
      if (slot === 0 && action === 'cast') assert.deepEqual(payload, { skill: 1, target: 1 });
      if (slot === 0 && action === 'cast') m.cast(slot, payload.skill, payload.target);
    },
    new Set([1, 2, 3]),
  );
  assert.equal(m.combatants[1].hp, 145);
});

test('only a successful Ice Blink delays Froze’s next basic and preserves longer recovery', () => {
  for (const remaining of [0, 3, 14]) {
    const match = arena('froze', 'alice');
    const [caster, , enemy] = match.combatants;
    caster.basic = remaining;
    assert.equal(match.cast(0, 1, -1), false);
    assert.equal(caster.basic, remaining);
    assert.ok(match.cast(0, 1, enemy.slot));
    const recovery = Math.max(remaining, 6);
    assert.equal(caster.basic, recovery);
    assert.ok(match.cast(0, 2), 'Ice Shield is available during basic recovery');
    const hp = enemy.hp;
    advance(match, recovery - 1);
    assert.equal(enemy.hp, hp);
    match.step();
    const basic = match.actions.findLast((cue) => cue.slot === 0 && cue.skill === 'basic');
    assert.equal(basic.tick, recovery);
    assert.equal(enemy.hp, hp);
    advance(match, basic.releaseTick - match.tick);
    assert.equal(
      enemy.hp,
      hp - championDamage(enemy.hero, 'unconfirmed', HEROES.froze.basicAttack),
    );
  }
});

test('Froze spends ice crystals, flashes only chilled targets and absorbs one hostile skill', () => {
  const m = arena('froze', 'alice'),
    [r, , enemy] = m.combatants;
  const hp = enemy.hp;
  assert.ok(m.cast(0, 1, enemy.slot));
  m.step();
  assert.equal(enemy.hp, hp);
  assert.ok(Math.abs(r.z - (enemy.z - 0.85)) < 0.01);
  assert.ok(m.cast(0, 0, enemy.slot));
  advance(m, 25);
  assert.equal(r.heroView.iceCrystals, 2);
  const chilledHp = enemy.hp;
  assert.ok(m.cast(0, 1, enemy.slot));
  m.step();
  assert.equal(enemy.hp, chilledHp - championDamage(enemy.hero, 'magic', 155));
  assert.equal(r.heroView.iceCrystals, 0);
  assert.equal(m.cast(0, 2), false);
  enemy.x = 3; // Leave the first boss lane so the rival survives to test the shield.
  advance(m, 63);
  assert.equal(r.heroView.iceCrystals, 1);
  assert.ok(m.cast(0, 2));
  const start = r.hp;
  assert.ok(m.cast(2, 1, 0));
  m.step();
  assert.equal(r.hp, start);
  assert.equal(r.silenced, 0);
});

test('Magnus changes modes without rage and forces nearby rivals to focus him', () => {
  const m = arena('magnus'),
    [r, , enemy] = m.combatants;
  enemy.z = 2;
  assert.equal(r.rage, 0);
  assert.ok(m.cast(0, 3));
  assert.ok(r.heroView.shieldMode);
  assert.ok(m.cast(0, 1));
  m.step();
  assert.equal(enemy.taunt.from, 0);
  assert.equal(m.cast(2, 1, 0), false);
  r.hp -= 30;
  const hp = r.hp;
  assert.ok(m.cast(0, 2));
  assert.ok(r.hp > hp);
  assert.ok(m.cast(0, 0));
  assert.ok(r.dash);
  advance(m, 2 * m.tickRate - 1);
  assert.ok(r.dash);
  m.step();
  assert.equal(r.dash, null);
  advance(m, r.cooldowns[3]);
  assert.ok(m.cast(0, 3));
  assert.equal(r.heroView.shieldMode, false);
});

test('Magnus steers his shield charge at one pace and cannot stop it', () => {
  const m = arena('magnus'),
    [r] = m.combatants;
  assert.ok(m.cast(0, 3));
  assert.ok(m.cast(0, 0));
  const started = { x: r.x, z: r.z };
  advance(m, 6);
  // Nothing steers it: the charge holds its way and keeps going.
  assert.ok(r.dash?.steeredRun);
  assert.ok(Math.abs(r.x - started.x) < 1e-6);
  const turned = { x: r.x, z: r.z };
  assert.ok(m.move(0, 1, 0));
  advance(m, 6);
  assert.ok(r.x > turned.x + 0.5, 'the charge turns the way it is steered');
  const released = r.x;
  assert.ok(m.move(0, 0, 0));
  advance(m, 6);
  assert.ok(r.x > released + 0.5, 'letting go does not stop the charge');
  advance(m, r.dash.ticks - r.dash.elapsed);
  assert.equal(r.dash, null);
});

test('only original runners enter practice and every original bot uses its full kit', () => {
  assert.equal(ORIGINAL_HERO_IDS.length, 17);
  assert.equal(Object.keys(borrowedKits).length, 13);
  for (const hero of HERO_IDS) {
    const seats = [{ actor: 1, hero: null }];
    const available = isOriginalHero(hero);
    assert.equal(applyPick(seats, 1, hero), available);
    if (!available) {
      assert.deepEqual(practiceRoster(hero), practiceRoster('hammer'));
      continue;
    }
    const roster = practiceRoster(seats[0].hero);
    assert.equal(new Set(roster).size, 4);
    assert.ok(roster.every(isOriginalHero));
    const used = new Set();
    const [runner, ally, rival, other] = roster;
    // An early wagon win can leave too little time to use R. Try the same opponents
    // in different slots and as the runner's ally until every action has been seen.
    for (const team of [
      roster,
      [runner, rival, ally, other],
      [runner, ally, other, rival],
      [runner, rival, other, ally],
      [runner, other, ally, rival],
      [runner, other, rival, ally],
    ]) {
      const match = new RaidMatch(team);
      const sim = new RaidSimulation(match, new Set());
      assert.equal(match.combatants[0].hero, hero);
      while (!match.result && match.tick < ROUND_TICKS) {
        sim.step();
        for (const a of match.actions) if (a.slot === 0) used.add(a.skill);
      }
      assert.ok(match.result);
      assert.ok(match.combatants[0].objectiveDamage > 0);
      if (team === roster)
        for (const skill of [0, 1, 2, 'basic']) assert.ok(used.has(skill), hero + ' ' + skill);
      if (used.has(3)) break;
    }
    // Matches can all end by destruction before rage fills. Then check the bot with full rage.
    if (!used.has(3)) {
      const match = new RaidMatch(roster);
      const sim = new RaidSimulation(match, new Set());
      match.combatants[0].rage = 100;
      while (!match.result && !used.has(3)) {
        sim.step();
        for (const a of match.actions) if (a.slot === 0) used.add(a.skill);
      }
    }
    assert.deepEqual([...used].sort(), [0, 1, 2, 3, 'basic'].sort(), hero);
  }
});

test('Jade casts from the orb carrier, chains through an ally and reduces repeated hits', () => {
  const match = new RaidMatch(['jade', 'hammer', 'rend', 'bastion']);
  const [jade, carrier, rival, other] = match.combatants;
  for (const r of match.combatants) Object.assign(r, { basic: 300, brake: 0.4, appliedBrake: 0.4 });
  Object.assign(jade, { x: 0, z: -12 });
  Object.assign(carrier, { x: 0, z: 0 });
  Object.assign(rival, { x: 0, z: 2.5 });
  Object.assign(other, { x: 0, z: -14 });
  assert.ok(match.cast(0, 0, 1));
  assert.equal(carrier.barrier.until, 75);
  assert.equal(carrier.barrier.amount, 140);
  const aim = match.previewSkill(0, 1, null);
  assert.equal(aim.origin, carrier);
  assert.equal(aim.radius, 3);
  assert.ok(match.cast(0, 1));
  match.step();
  assert.deepEqual(rival.slows[0], { ticks: 30, percent: 20, delay: 0 });
  assert.equal(other.slowed, 0);
  assert.ok(carrier.hasteTicks && !jade.hasteTicks);
  // Put the orb on Jade. The ally is the only reachable first hop, followed by the rival.
  jade.z = 0;
  carrier.z = 3;
  rival.z = 6;
  other.z = -30;
  jade.cooldowns[0] = 0;
  assert.ok(match.cast(0, 0, 0));
  const allyHp = carrier.hp,
    hp = rival.hp;
  const cast = match.actions.length;
  assert.ok(match.cast(0, 2));
  // The first link leaves with the cast; the others follow one every 6 ticks.
  const hops = [];
  for (let tick = 0; tick < 4 * 6; tick++) {
    for (const cue of match.actions.slice(cast))
      if (cue.slot === 0 && cue.skill === 2 && !hops.includes(cue)) hops.push(cue);
    match.step();
  }
  assert.equal(hops.length, 4);
  assert.deepEqual(
    hops.map((cue) => cue.tick - hops[0].tick),
    [0, 6, 12, 18],
  );
  assert.deepEqual(
    hops.map((cue) => Boolean(cue.followUp)),
    [false, true, true, true],
  );
  const chain = hops.map((cue) => cue.lines[0]);
  assert.deepEqual(chain[0], { from: { x: 0, z: 0 }, to: { x: 0, z: 3 } });
  assert.deepEqual(chain[1].to, { x: 0, z: 6 });
  for (let hop = 1; hop < 4; hop++) assert.deepEqual(chain[hop].from, chain[hop - 1].to);
  assert.equal(carrier.hp, allyHp);
  assert.deepEqual(chain[2].to, wagonContact(chain[1].to, hops[2].tick));
  assert.deepEqual(chain[3].to, { x: 0, z: 6 });
  const chainDamage =
    championDamage(rival.hero, 'magic', 115, undefined, lightningAffinity) +
    championDamage(rival.hero, 'magic', 57.5, undefined, lightningAffinity);
  assert.equal(hp - rival.hp, chainDamage);
  // A single enemy and the caster can relay four jumps; the second hit deals half damage.
  carrier.z = -25;
  rival.z = -5;
  jade.z = -8;
  other.z = -30;
  jade.cooldowns[2] = 0;
  rival.hp = HEROES.rend.hp;
  const before = rival.hp;
  assert.ok(match.cast(0, 2));
  for (let tick = 0; tick < 4 * 6; tick++) match.step();
  assert.equal(before - rival.hp, chainDamage);
});

test('Jade releases five beams and a local burst from the ally carrying the orb', () => {
  const match = new RaidMatch(['jade', 'hammer', 'rend', 'bastion']);
  const [jade, ally, near, between] = match.combatants;
  for (const r of match.combatants) Object.assign(r, { basic: 90, brake: 0.4, appliedBrake: 0.4 });
  Object.assign(jade, { x: -3, z: -9 });
  Object.assign(ally, { x: 0, z: 0 });
  Object.assign(near, { x: 0, z: 0.1 });
  Object.assign(between, { x: 2.35, z: 3.24 });
  assert.ok(match.cast(0, 0, 1));
  jade.rage = 100;
  assert.ok(match.cast(0, 3));
  const cue = match.actions.at(-1);
  assert.equal(cue.lines.length, 5);
  assert.ok(cue.lines.every((l) => l.from.x === 0 && l.from.z === 0));
  const hp = between.hp;
  match.step();
  const beam = championDamage(near.hero, 'magic', 180);
  const additionalBeam = championDamage(near.hero, 'magic', 63);
  const burst = championDamage(near.hero, 'magic', 180);
  // The column lands first; the beams leave it once it has gathered and then reach their ends.
  assert.equal(near.hp, HEROES.rend.hp - burst);
  for (let tick = 0; tick < ultimateGatherTicks + ultimateSpreadTicks; tick++) match.step();
  assert.equal(near.hp, HEROES.rend.hp - beam - 2 * additionalBeam - burst);
  assert.equal(between.hp, hp);
  assert.equal(jade.rage, 0);
});

test('the Jade R column rides its carrier while it gathers and parts from where they are', () => {
  const match = new RaidMatch(['jade', 'hammer', 'rend', 'bastion']);
  const [jade, ally, left, moved] = match.combatants;
  for (const r of match.combatants) Object.assign(r, { basic: 90, brake: 0.4, appliedBrake: 0.4 });
  Object.assign(jade, { x: -3, z: -9 });
  Object.assign(ally, { x: 0, z: 0 });
  // One rival waits where the column landed, the other where its carrier will be.
  Object.assign(left, { x: 0, z: 0.1 });
  Object.assign(moved, { x: 6, z: 0.1 });
  assert.ok(match.cast(0, 0, 1));
  jade.rage = 100;
  assert.ok(match.cast(0, 3));
  const cast = match.actions.at(-1);
  assert.equal(cast.carriedBy, ally.slot);
  const burst = championDamage(left.hero, 'magic', 180);
  match.step();
  assert.equal(left.hp, HEROES.rend.hp - burst);
  ally.x = 6;
  const hp = moved.hp;
  for (let tick = 0; tick < ultimateGatherTicks; tick++) match.step();
  const release = match.actions.find((cue) => cue.skill === 3 && cue.followUp);
  assert.ok(release);
  assert.ok(release.lines.every((l) => l.from.x === 6 && Math.abs(l.from.z) < 1e-9));
  for (let tick = 0; tick < ultimateSpreadTicks; tick++) match.step();
  assert.ok(moved.hp < hp);
  // The beams left from the carrier, far from where the column first landed.
  assert.ok(left.hp >= HEROES.rend.hp - burst);
});

test('Jade E needs an enemy its chain would strike, and previews the links it would leap', () => {
  const match = new RaidMatch(['jade', 'hammer', 'rend', 'bastion']);
  const [jade, ally, rival, other] = match.combatants;
  Object.assign(jade, { x: 0, z: 0 });
  Object.assign(ally, { x: 0, z: 3 });
  Object.assign(rival, { x: 0, z: 30 });
  Object.assign(other, { x: 0, z: -30 });
  // Only an ally is near: nothing to strike, so the chain does not go out.
  const alone = match.previewSkill(0, 2, null);
  assert.equal(alone.status, 'needTarget');
  assert.ok(alone.links.every((link) => !link.strikes));
  assert.equal(match.cast(0, 2), false);
  assert.equal(jade.cooldowns[2], 0);
  // Through the ally it reaches a rival: the preview shows the relay and the strike.
  rival.z = 6;
  const aim = match.previewSkill(0, 2, null);
  assert.equal(aim.status, 'ready');
  assert.deepEqual(aim.links.slice(0, 2), [
    { from: { x: 0, z: 0 }, to: { x: 0, z: 3 } },
    { from: { x: 0, z: 3 }, to: { x: 0, z: 6 }, strikes: true },
  ]);
  assert.ok(match.cast(0, 2));
});

test('a Jade R pillar hits what it passes, not what steps onto its line behind it', () => {
  const match = new RaidMatch(['jade', 'hammer', 'rend', 'bastion']);
  const [jade, ally, behind, ahead] = match.combatants;
  for (const r of match.combatants) Object.assign(r, { basic: 90, brake: 0.4, appliedBrake: 0.4 });
  Object.assign(jade, { x: -3, z: -9 });
  Object.assign(ally, { x: 0, z: 0 });
  Object.assign(behind, { x: 9, z: 9 });
  Object.assign(ahead, { x: -9, z: 9 });
  assert.ok(match.cast(0, 0, 1));
  jade.rage = 100;
  assert.ok(match.cast(0, 3));
  const [{ from, to }] = match.actions.at(-1).lines;
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  const along = (share) => ({
    x: from.x + ((to.x - from.x) * share) / 1,
    z: from.z + ((to.z - from.z) * share) / 1,
  });
  const hp = [behind.hp, ahead.hp];
  // Halfway out, one rival steps onto the line the pillar has passed and one waits further on.
  const halfway = ultimateGatherTicks + ultimateSpreadTicks / 2;
  for (let tick = 0; tick < halfway; tick++) match.step();
  Object.assign(behind, along(1.5 / length));
  Object.assign(ahead, along(0.9));
  for (let tick = 0; tick < ultimateSpreadTicks / 2 + 4; tick++) match.step();
  assert.equal(behind.hp, hp[0]);
  assert.ok(ahead.hp < hp[1]);
});

test('matched slots use rank-one timing, patched values and the actual borrowed kit', () => {
  for (const [hero, expected] of [
    ['hammer', [8, 16, 14]],
    ['orc', [8, 16, 14]],
    ['longshot', [13, 14, 16]],
    ['alice', [11, 11, 12]],
    ['kali', [4, 11, 13]],
    ['rildin', [7, 15, 7]],
    ['kaiken', [6, 7, 16]],
    ['magnus', [17, 17, 17]],
    ['drizz', [15, 8, 8]],
    ['abyss', [9, 12, 23]],
    ['hof', [15, 15, 16]],
    ['vallet', [7, 9, 21]],
    ['freesia', [12, 9, 18]],
  ])
    assert.deepEqual(
      [0, 1, 2].map((i) => raidSkillCooldown(hero, i) / RAID_HZ),
      expected,
      hero,
    );
  assert.equal(originalCooldownSeconds('alice', 0, 4), 8);
  assert.equal(originalCooldownSeconds('froze', 0), undefined);
  const m = arena('hammer');
  assert.ok(m.cast(0, 0));
  assert.equal(m.combatants[0].cooldowns[0], 240);
  advance(m, 239);
  // One tick early, the press is held and casts the tick the cooldown ends.
  assert.ok(m.cast(0, 0));
  assert.equal(m.bufferedCast(0)?.skill, 0);
  assert.equal(m.combatants[0].cooldowns[0], 1);
  m.step();
  assert.equal(m.bufferedCast(0), null);
  assert.equal(m.combatants[0].cooldowns[0], 240);
});

test('Magnus spends and recovers each mode cooldown independently', () => {
  const m = arena('magnus');
  const r = m.combatants[0];
  assert.ok(m.cast(0, 1));
  assert.ok(m.cast(0, 3));
  assert.equal(r.cooldowns[1], 0);
  advance(m, 30);
  assert.ok(m.cast(0, 1));
  advance(m, 134);
  assert.ok(m.cast(0, 3), 'one tick early, the stance change is held');
  assert.equal(m.bufferedCast(0)?.skill, 3);
  m.step();
  assert.equal(m.bufferedCast(0), null);
  assert.equal(r.cooldowns[1], 17 * RAID_HZ - 165);
  advance(m, 165);
  assert.ok(m.cast(0, 3));
  assert.equal(r.cooldowns[1], 17 * RAID_HZ - 300);
});

test('both Magnus stances recover during a knockout and keep their own remaining times', () => {
  const m = arena('magnus', 'rend');
  const r = m.combatants[0];
  assert.ok(m.cast(0, 2));
  advance(m, RAID_HZ);
  assert.ok(m.cast(0, 3));
  assert.ok(m.cast(0, 1));
  r.hp = 1;
  r.barrier = null;
  assert.ok(m.cast(2, 1, 0));
  m.step();
  assert.equal(r.respawn, 10 * RAID_HZ);
  assert.equal(r.heroView.shieldMode, false);
  advance(m, r.respawn);
  assert.equal(r.cooldowns[2], 17 * RAID_HZ - (11 * RAID_HZ + 1));
  assert.ok(m.cast(0, 3));
  assert.equal(r.cooldowns[1], 17 * RAID_HZ - (10 * RAID_HZ + 1));
  assert.equal(m.cast(0, 1), false);
});
