import { frozeTuning } from '../../../src/game/heroes/froze/tuning.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { RAID_LIGHTNING } from '../../../src/content/raid/arena/boss-lightning.ts';
import {
  activeSlow,
  applyAuthoredCrowdControl,
  slow,
} from '../../../src/game/combat/crowd-control.ts';
import {
  RaidBoss,
  RAID_COUNTERS,
  RAID_ELECTRIC_GRID,
  inElectricCell,
  raidElectricColumnX,
  raidElectricRowZ,
  raidElectricRowStepTicks,
} from '../../../src/game/raid/arena/raid-boss.ts';
import { canUseHeroSkill } from '../../../src/game/heroes/hero-catalog.ts';
import {
  RaidMatch,
  RAID_HZ,
  ROUND_TICKS,
  raidRunnerPositionAfter,
} from '../../../src/game/raid/raid-match.ts';
import { RaidRound } from '../../../src/game/raid/session/raid-round.ts';
import { driveRaidBots } from '../../../src/game/raid/bots/raid-bots.ts';
import { RAID_ROAD_WIDTH, RAID_RUN_LIMIT_X } from '../../../src/game/raid/raid-rules.ts';
import { RAID_FRONT_Z, RAID_REAR_Z } from '../../../src/game/raid/movement/runner-motion.ts';
import { wagonCenter } from '../../../src/game/raid/arena/wagon.ts';
import { WAGON_BODY } from '../../../src/game/structures/wagon.ts';

test('eight 2m columns cover the road with one owner per seam and rows keep the same 2m pitch', () => {
  const { columns, width, depth } = RAID_ELECTRIC_GRID;
  assert.equal(columns, 8);
  assert.equal(width, 2);
  assert.equal(width * columns, RAID_ROAD_WIDTH);
  assert.equal(depth, width);
  const cells = Array.from({ length: columns }, (_, col) => ({
    x: raidElectricColumnX(col),
    z: 0,
  }));
  assert.equal(cells[0].x - width / 2, -RAID_ROAD_WIDTH / 2);
  assert.equal(cells.at(-1).x + width / 2, RAID_ROAD_WIDTH / 2);
  for (let col = 1; col < columns; col++) {
    const seam = { x: cells[col].x - width / 2, z: 0 };
    assert.deepEqual(
      cells.filter((cell) => inElectricCell(cell, seam)),
      [cells[col]],
    );
  }
  assert.equal(inElectricCell(cells[4], { x: 0, z: depth / 2 }), false);
  assert.equal(inElectricCell(cells[4], { x: 0, z: -depth / 2 }), true);
  assert.equal(raidElectricRowZ(0, 15), raidElectricRowZ(0, 0) - 3);
});

test('aiming at the centre seam, landing damage and bot jumps all include only the right-hand tile', () => {
  for (const x of [-0.001, 0, 0.001]) {
    const match = new RaidMatch(['hammer', 'rime', 'jade', 'longshot']);
    const runner = match.combatants[0];
    for (const r of match.combatants) r.basic = 9999;
    Object.assign(runner, { x: 0, z: RAID_FRONT_Z });
    while (match.tick < 80) match.step();
    assert.equal(match.hazard.cells[0].column, 4);
    runner.x = x;
    let wouldJump = false;
    driveRaidBots(
      match,
      (_, action) => {
        if (action === 'jump') wouldJump = true;
      },
      new Set([1, 2, 3]),
    );
    assert.equal(wouldJump, x >= 0);
    const hp = runner.hp;
    while (match.tick < 90) match.step();
    assert.equal(hp - runner.hp, x >= 0 ? RAID_COUNTERS.low.damage : 0);
  }
});

function formation(turn, combatants, height = () => 0) {
  const boss = new RaidBoss();
  const { firstWarningTick, attackIntervalTicks } = RAID_LIGHTNING;
  const start = firstWarningTick + turn * attackIntervalTicks;
  const frames = [];
  const hits = [];
  for (let t = 0; t < attackIntervalTicks; t++) {
    boss.step(start + t, combatants, height, (slot, damage, stun) =>
      hits.push({ slot, t, damage, stun }),
    );
    frames.push(boss.counter);
  }
  return { frames, hits };
}
const columnsOf = (cells) => [...new Set(cells.map((c) => c.column))].sort((a, b) => a - b);

test('a runner on the newly reachable outside lane can be targeted by a straight low discharge', () => {
  for (const [x, column] of [
    [-RAID_RUN_LIMIT_X, 0],
    [RAID_RUN_LIMIT_X, 7],
  ]) {
    const target = { slot: 0, x, z: 0, respawn: 0 };
    assert.deepEqual(columnsOf(formation(0, [target]).frames[0].cells), [column]);
  }
});

test('the longitudinal pillars warn and strike front and rear together in three successive layouts', () => {
  const at = (slot, column, z) => ({ slot, x: raidElectricColumnX(column), z, respawn: 0 });
  const combatants = [at(0, 1, RAID_FRONT_Z), at(1, 6, -29), at(2, 4, 0), at(3, 5, -5)];
  const { frames, hits } = formation(1, combatants, () => 2);
  for (const [wave, lanes] of [
    [1, 6],
    [2, 5],
    [1, 2],
  ].entries()) {
    const offset = wave * 45;
    const warning = frames[offset];
    assert.equal(warning.pattern, 'longitudinal');
    assert.ok(warning.cells.every((cell) => cell.phase === 'warning' && cell.ticks === 33));
    const impact = frames[offset + 33].cells;
    assert.ok(impact.every((cell) => cell.phase === 'impact' && cell.ticks === 9));
    assert.deepEqual(
      impact.map((c) => [c.row, c.column]),
      warning.cells.map((c) => [c.row, c.column]),
    );
    for (const row of new Set(impact.map((c) => c.row))) {
      assert.deepEqual(columnsOf(impact.filter((c) => c.row === row)), lanes);
    }
    assert.ok(new Set(impact.map((c) => c.row)).size >= 6);
    assert.equal(frames[offset + 42], null);
  }
  assert.deepEqual(
    hits.map(({ slot, t }) => [slot, t]),
    [
      [0, 33],
      [1, 33],
      [3, 78],
      [0, 123],
    ],
  );
  assert.ok(
    hits.every(
      (h) => h.damage === RAID_COUNTERS.pillar.damage && h.stun === RAID_COUNTERS.pillar.stunTicks,
    ),
  );
});

test('pillar banks and wide ground waves flash on successive tiles through the last playable metre', () => {
  for (const [turn, kind, column] of [
    [3, 'pillar', 1],
    [8, 'low', 4],
    [19, 'pillar', 6],
  ]) {
    const combatants = [RAID_FRONT_Z, RAID_REAR_Z + 0.5, RAID_REAR_Z, RAID_REAR_Z + 0.5].map(
      (z, slot) => ({ slot, x: raidElectricColumnX(column), z, respawn: 0 }),
    );
    const { frames, hits } = formation(turn, combatants, (r) => (r.slot === 3 ? 2 : 0));
    const first = frames[0];
    assert.ok(first.advancing);
    assert.ok(first.outlinedWarnings);
    assert.equal(first.kind, kind);
    const start = RAID_LIGHTNING.firstWarningTick + turn * RAID_LIGHTNING.attackIntervalTicks;
    const rows = [];
    for (const [t, frame] of frames.entries()) {
      for (const cell of frame?.cells ?? []) {
        assert.equal(cell.z, raidElectricRowZ(cell.row, start + t));
        // A pillar row stays lit a few ticks after the next row strikes.
        if (cell.phase === 'impact' && !rows.includes(cell.row)) rows.push(cell.row);
      }
    }
    assert.ok(rows.length > 8);
    assert.ok(rows.slice(1).every((row, i) => row === rows[i] - 1));
    const strikeTicks = frames.flatMap((frame, tick) =>
      frame?.cells.some((cell) => cell.phase === 'impact' && cell.ticks === frame.activeTicks)
        ? [tick]
        : [],
    );
    const step = kind === 'low' ? 9 : 6;
    assert.equal(raidElectricRowStepTicks(kind), step);
    assert.equal(strikeTicks[1] - strikeTicks[0], step);
    assert.deepEqual(
      hits.map(({ slot }) => slot).sort((a, b) => a - b),
      kind === 'low' ? [0, 1, 2] : [0, 1, 2, 3],
    );
    assert.ok(hits.at(-1).t > hits[0].t);
    assert.equal(frames.at(-1), null);
  }
});

test('the right bank follows the approaching left bank and both flash all the way to the rear', () => {
  const combatants = [
    [1, RAID_FRONT_Z],
    [5, RAID_FRONT_Z],
    [1, RAID_REAR_Z],
    [5, RAID_REAR_Z],
  ].map(([column, z], slot) => ({ slot, x: raidElectricColumnX(column), z, respawn: 0 }));
  const { frames, hits } = formation(15, combatants);
  const delay = RAID_LIGHTNING.advancingHalfWaveDelay;
  assert.ok(frames[0].advancing);
  assert.deepEqual(columnsOf(frames[0].cells), RAID_LIGHTNING.columns.left);
  assert.ok(
    frames[delay].cells.some(
      (cell) => cell.column === 5 && cell.ticks === RAID_COUNTERS.pillar.windup,
    ),
  );
  assert.deepEqual(
    hits.map(({ slot }) => slot),
    [0, 1, 2, 3],
  );
  assert.ok(hits.every((hit, i) => !i || hits[i - 1].t < hit.t));
});

test('an adjacent pillar pair gives way to four on the left and a lonely right edge, then the right three', () => {
  const combatants = [0, 1, 2, 3].map((slot) => ({
    slot,
    x: raidElectricColumnX([3, 4, 5, 7][slot]),
    z: -8,
    respawn: 0,
  }));
  const { frames, hits } = formation(17, combatants);
  assert.deepEqual(columnsOf(frames[0].cells), [3, 4]);
  assert.deepEqual(columnsOf(frames[84].cells), [0, 1, 2, 3, 7]);
  assert.deepEqual(
    hits.map((h) => [h.slot, h.t]),
    [
      [0, 42],
      [1, 42],
      [0, 126],
      [3, 126],
    ],
  );
  assert.deepEqual(columnsOf(formation(19, combatants).frames[0].cells), [5, 6, 7]);
});

function advancingStrikes(frames, green) {
  const strikes = [];
  for (const [t, frame] of frames.entries()) {
    const cells = frame?.cells.filter(
      (cell) =>
        cell.phase === 'impact' &&
        cell.ticks === frame.activeTicks &&
        (cell.green ?? frame.green) === green,
    );
    if (!cells?.length) continue;
    const { row, z } = cells[0];
    assert.ok(frame.advancing);
    assert.ok(cells.every((cell) => cell.row === row));
    if (strikes.length) {
      assert.equal(row, strikes.at(-1).row - 1);
      assert.ok(z < strikes.at(-1).z);
    }
    const { windup } = RAID_COUNTERS[frame.kind];
    const warning = frames[t - windup].cells.filter(
      (cell) => cell.row === row && cell.ticks === windup && (cell.green ?? frame.green) === green,
    );
    if (!strikes.length)
      assert.ok(warning[0].z > wagonCenter(frame.startedAt).z + WAGON_BODY.halfDepth);
    assert.deepEqual(columnsOf(warning), columnsOf(cells));
    strikes.push({ row, z, t, columns: columnsOf(cells) });
  }
  assert.ok(strikes.length > 8);
  assert.ok(strikes.at(-1).z <= RAID_REAR_Z + RAID_ELECTRIC_GRID.depth);
  return strikes;
}

test('blue rows advance without changing lanes, including after a reflecting green pair', () => {
  const runner = { slot: 0, x: 0, z: -5, respawn: 0 };
  for (const [turn, columns] of [
    [5, [3, 4, 5, 6, 7]],
    [42, [0, 1, 6, 7]],
  ]) {
    const { frames, hits } = formation(turn, [runner]);
    const strikes = advancingStrikes(frames, false);
    assert.deepEqual(
      strikes.map((row) => row.columns),
      strikes.map(() => columns),
    );
    if (turn === 5) {
      assert.equal(
        strikes[0].t,
        RAID_COUNTERS.pillar.windup + RAID_LIGHTNING.gateFollowupDelayTicks,
      );
    } else {
      assert.equal(frames[0].zigzag, false);
      assert.deepEqual(hits, [], 'the central gap stays open');
    }
  }
});

test('green pillars and low arcs reflect on contact and continue through successive road rows', () => {
  const runner = { slot: 0, x: 0, z: -5, respawn: 0 };
  for (const [turn, expected] of [
    [9, [[2], [3], [4], [5], [6], [7], [6], [5]]],
    [
      5,
      [
        [1, 6],
        [2, 5],
        [3, 4],
        [2, 5],
        [1, 6],
        [0, 7],
        [1, 6],
        [2, 5],
      ],
    ],
    [
      6,
      [
        [0, 1, 6, 7],
        [1, 2, 5, 6],
        [2, 3, 4, 5],
        [1, 2, 5, 6],
        [0, 1, 6, 7],
      ],
    ],
  ]) {
    const { frames } = formation(turn, [runner]);
    assert.ok(frames[0].zigzag);
    const strikes = advancingStrikes(frames, true);
    assert.deepEqual(
      strikes.slice(0, expected.length).map((row) => row.columns),
      expected,
    );
    const contact = strikes[expected.length - 2];
    const column = contact.columns[0];
    const targets = [column, column, 7 - column].map((col, slot) => ({
      slot,
      x: raidElectricColumnX(col),
      z: contact.z,
      respawn: 0,
    }));
    // The advancing row that actually overlaps the target determines damage and jump clearance.
    const { hits } = formation(turn, targets, (target) => (target.slot === 1 ? 2 : 0));
    assert.ok(hits.some(({ slot, t }) => slot === 0 && t === contact.t));
    assert.equal(
      hits.some(({ slot }) => slot === 1),
      turn !== 6,
    );
  }
});

function beforeFirstLowImpact(hero) {
  const match = new RaidMatch(hero);
  const [runner] = match.combatants;
  for (const r of match.combatants)
    Object.assign(r, {
      x: r.slot ? 6 : 0,
      z: RAID_FRONT_Z,
      basic: 1000,
      brake: 0.4,
      appliedBrake: 0.4,
    });
  while (!match.hazard) match.step();
  const impactTick = match.hazard.startedAt + RAID_COUNTERS.low.windup;
  while (match.tick < impactTick - 1) match.step();
  assert.equal(runner.stunned, 0);
  return { match, runner, hp: runner.hp };
}

test('one electric contact deals damage and stuns for exactly the configured ticks before held movement resumes', () => {
  const { match, runner, hp } = beforeFirstLowImpact('hammer');
  const { damage, stunTicks } = RAID_COUNTERS.low;
  match.step();
  assert.equal(runner.hp, hp - damage);
  assert.equal(runner.stunned, 0.6 * RAID_HZ);
  assert.ok(match.move(runner.slot, 1, 1));
  const { x, z } = runner;
  for (let remaining = stunTicks; remaining > 0; remaining--) {
    assert.equal(runner.stunned, remaining);
    assert.deepEqual(raidRunnerPositionAfter(runner, 0.5), { x, z });
    assert.equal(canUseHeroSkill(runner, 0), false);
    assert.equal(match.cast(runner.slot, 0), false);
    assert.equal(match.jump(runner.slot), false);
    match.step();
    assert.deepEqual({ x: runner.x, z: runner.z }, { x, z });
    assert.equal(runner.hp, hp - damage);
  }
  assert.equal(runner.stunned, 0);
  assert.ok(match.cast(runner.slot, 0));
  match.step();
  assert.ok(runner.x > x);
  assert.ok(runner.z < z);
});

test('an ice shield blocks the electric hit, a counter does not, Whirlwind resists its stun and a damage barrier only absorbs its damage', () => {
  const shielded = beforeFirstLowImpact('froze');
  shielded.runner.heroView.guardUntil = shielded.match.tick + 5;
  shielded.match.step();
  assert.equal(shielded.runner.hp, shielded.hp);
  assert.equal(shielded.runner.stunned, 0);
  assert.equal(shielded.runner.heroView.guardUntil, 0);

  // Rildin's counter answers blows, not magic: the lightning goes through and the stance stays.
  const countering = beforeFirstLowImpact('rildin');
  assert.ok(countering.match.cast(0, 1));
  countering.match.step();
  assert.equal(countering.runner.hp, countering.hp - RAID_COUNTERS.low.damage);
  assert.equal(countering.runner.stunned, RAID_COUNTERS.low.stunTicks);
  assert.ok(countering.runner.heroView.guardUntil > countering.match.tick);

  // Phased out, Abyss is no target for the lightning at all.
  const phased = beforeFirstLowImpact('abyss');
  assert.ok(phased.match.cast(0, 2));
  phased.match.step();
  assert.equal(phased.runner.hp, phased.hp);
  assert.equal(phased.runner.stunned, 0);

  const spinning = beforeFirstLowImpact('hammer');
  assert.ok(spinning.match.cast(0, 2));
  spinning.match.step();
  assert.equal(spinning.runner.hp, spinning.hp - RAID_COUNTERS.low.damage);
  assert.equal(spinning.runner.stunned, 0);
  assert.ok(spinning.runner.spinTicks > 0);

  const protectedRunner = beforeFirstLowImpact('hammer');
  protectedRunner.runner.barrier = {
    amount: RAID_COUNTERS.low.damage,
    until: protectedRunner.match.tick + 2,
  };
  protectedRunner.match.step();
  assert.equal(protectedRunner.runner.barrier, null);
  assert.equal(protectedRunner.runner.hp, protectedRunner.hp);
  assert.equal(protectedRunner.runner.stunned, RAID_COUNTERS.low.stunTicks);
});

test('a damage ward halves electric damage and a shorter discharge cannot replace a longer stun', () => {
  const { damage, stunTicks } = RAID_COUNTERS.low;
  for (const previousStun of [0, stunTicks + 8]) {
    const { match, runner, hp } = beforeFirstLowImpact('hammer');
    runner.shield = 45;
    runner.stunned = previousStun;
    match.step();
    assert.equal(runner.hp, hp - Math.ceil(damage / 2));
    assert.equal(runner.stunned, Math.max(previousStun - 1, stunTicks));
  }
});

test('respawn invulnerability blocks both damage and stun from a live road discharge', () => {
  const { match, runner, hp } = beforeFirstLowImpact('hammer');
  runner.respawnInvulnerableUntil = match.tick + 2;
  const rage = runner.rage;
  match.step();
  assert.equal(runner.hp, hp);
  assert.equal(runner.rage, rage);
  assert.equal(runner.stunned, 0);
  assert.ok(
    !match.healthChanges.some((change) => change.tick === match.tick && change.target === 0),
  );
});

test('stagger holds steering and basic attacks, denies jumps and casts, then restores held movement while a subsequent stun bypasses stagger recovery', () => {
  const match = new RaidMatch(['bastion', 'theresa', 'rime', 'jade']);
  const [bastion, theresa, victim] = match.combatants;
  Object.assign(theresa, { x: 0, z: 0 });
  for (const runner of match.combatants) runner.basic = 100;
  assert.ok(match.cast(bastion.slot, 0));
  match.step();
  const { x, z } = victim;
  assert.equal(victim.staggered, 12);
  assert.equal(theresa.staggered, 0);
  assert.equal(match.jump(victim.slot), false);
  assert.equal(canUseHeroSkill(victim, 0), false);
  assert.equal(match.cast(victim.slot, 0), false);
  assert.equal(victim.cooldowns[0], 0);
  assert.ok(match.move(victim.slot, 1, 0));
  assert.deepEqual(raidRunnerPositionAfter(victim, 0.9), { x, z });
  victim.basic = 0;
  for (let i = 0; i < 12; i++) match.step();
  assert.deepEqual({ x: victim.x, z: victim.z }, { x, z });
  assert.equal(victim.basic, 0);
  assert.equal(victim.staggered, 0);
  assert.ok(match.jump(victim.slot));
  theresa.x = victim.x;
  theresa.z = victim.z - 2;
  assert.ok(match.cast(theresa.slot, 1, victim.slot));
  assert.equal(victim.stunned, 0);
  while (theresa.dash) match.step();
  assert.equal(victim.staggered, 0);
  assert.ok(victim.hp < victim.stats.hp && victim.x > x);
  assert.ok(victim.jumping > 0);
  assert.equal(victim.basic, 0);
  assert.equal(victim.stunned, 23);
  assert.equal(canUseHeroSkill(victim, 0), false);
});

test('frost slows opponents without blocking casts; a shorter frost hit preserves the longer slow', () => {
  const match = new RaidMatch(['rime', 'hammer', 'bastion', 'jade']);
  const [rime, ally, victim] = match.combatants;
  rime.rage = 100;
  assert.ok(match.cast(0, 3, 2));
  match.step();
  assert.equal(victim.slowed, 90);
  assert.ok(match.cast(0, 0));
  assert.ok(match.move(2, 1, 0));
  const x = victim.x;
  match.step();
  assert.equal(victim.slowed, 89);
  assert.ok(Math.abs(victim.x - x - (4.8 / 30) * 0.55) < 1e-8);
  assert.equal(ally.slowed, 0);
  assert.ok(match.cast(2, 0));
  for (let i = 0; i < 89; i++) match.step();
  assert.equal(victim.slowed, 0);
});

test('four-player replay reproduces contact stuns from both discharges and late zigzags alongside PvP stagger', () => {
  const seats = ['bastion', 'rime', 'jade', 'hammer'].map((hero, i) => ({ hero, actor: i + 1 }));
  const host = new RaidRound(seats),
    guest = new RaidRound(seats);
  assert.ok(host.enqueue(1, { seq: 1, action: 'cast', payload: { skill: 0 } }));
  const impacts = new Set();
  for (let i = 0; i < ROUND_TICKS && impacts.size < 4; i++) {
    const frames = host.advance(1);
    assert.ok(guest.replay(JSON.parse(JSON.stringify(frames))));
    if (i === 0) assert.equal(guest.match.combatants[2].staggered, 12);
    assert.deepEqual(guest.match.hazard, host.match.hazard);
    assert.deepEqual(guest.match.combatants, host.match.combatants);
    const hazard = guest.match.hazard;
    if (!hazard) continue;
    for (const hit of guest.match.healthChanges) {
      if (hit.tick !== guest.match.tick || hit.from !== null || hit.amount >= 0) continue;
      const victim = guest.match.combatants[hit.target];
      if (victim.respawn) continue;
      assert.equal(victim.stunned, 0.6 * RAID_HZ);
      impacts.add(hazard.kind + (hazard.zigzag ? '-zigzag' : ''));
    }
  }
  assert.deepEqual(impacts, new Set(['low', 'pillar', 'low-zigzag', 'pillar-zigzag']));
});

test('each slow has its own expiry and only the strongest active slow changes steering', () => {
  for (const order of [
    [slow(10, 20), slow(4, 50)],
    [slow(4, 50), slow(10, 20)],
  ]) {
    const match = new RaidMatch('hammer');
    const victim = match.combatants[0];
    for (const r of match.combatants) r.basic = 90;
    match.move(0, 1, 0);
    applyAuthoredCrowdControl(victim, order, match.tick, null);
    for (let tick = 0; tick <= 10; tick++) {
      const percent = tick < 4 ? 50 : tick < 10 ? 20 : 0;
      assert.equal(activeSlow(victim)?.percent ?? 0, percent);
      const x = victim.x;
      match.step();
      assert.ok(Math.abs(victim.x - x - (4.8 / 30) * (1 - percent / 100)) < 1e-8);
    }
  }
});

test('Frozen Ground locks actions for fifteen ticks before its two-second slow starts', () => {
  const match = new RaidMatch(['froze', 'jade', 'hammer', 'bastion']);
  const [caster, , target, immune] = match.combatants;
  for (const r of match.combatants) Object.assign(r, { basic: 1000, x: 0, z: 0 });
  caster.rage = 100;
  immune.x = 15;
  assert.ok(match.cast(0, 3));
  // Frozen Ground gathers for 21 ticks and strikes on the tick its windup ends.
  for (let i = 1; i < frozeTuning.r.windupFrames; i++) match.step();
  match.step();
  assert.equal(target.stunned, 15);
  assert.equal(immune.stunned, 0);
  assert.equal(activeSlow(target), undefined);
  assert.ok(match.move(2, 1, 0));
  const x = target.x;
  target.basic = 0;
  for (let i = 0; i < 15; i++) {
    assert.equal(match.jump(2), false);
    assert.equal(match.cast(2, 0), false);
    match.step();
  }
  assert.equal(target.x, x);
  assert.equal(target.basic, 0);
  assert.deepEqual(activeSlow(target), { percent: 40, ticks: 60, delay: 0 });
  assert.ok(match.cast(2, 0));
  for (let i = 0; i < 60; i++) match.step();
  assert.equal(activeSlow(target), undefined);
});

test('Whirlwind ignores a ground stun and Leap cannot land after a direct stun', () => {
  const match = new RaidMatch(['flare', 'hammer', 'hammer', 'hammer']);
  for (const r of match.combatants) Object.assign(r, { basic: 1000, x: 0, z: 0, rage: 100 });
  assert.ok(match.cast(0, 3, { x: 0, z: 0 }));
  const impact = match.actions.at(-1).fieldImpactTick;
  while (match.tick < impact - 1) match.step();
  assert.ok(match.cast(2, 2));
  assert.ok(match.cast(3, 1, { x: 1, z: 1 }));
  match.step();
  assert.equal(match.combatants[2].stunned, 0);
  assert.equal(match.combatants[3].stunned, 45);
  for (let i = 0; i < 16; i++) match.step();
  assert.equal(match.combatants[3].leap, null);
  assert.ok(!match.actions.some((a) => a.slot === 3 && a.skill === 1 && a.phase === 'ground'));
});

test('online replay agrees on a stun, expiry tick and the casting slot cooldown', () => {
  const seats = ['theresa', 'jade', 'hammer', 'longshot'].map((hero, i) => ({
    hero,
    actor: i + 1,
  }));
  const host = new RaidRound(seats),
    peer = new RaidRound(seats);
  assert.ok(host.enqueue(1, { seq: 1, action: 'cast', payload: { skill: 1, target: 2 } }));
  for (let tick = 1; tick <= 33; tick++) {
    assert.ok(peer.replay(JSON.parse(JSON.stringify(host.advance(1)))));
    assert.deepEqual(peer.match.combatants, host.match.combatants);
    assert.equal(peer.match.combatants[2].stunned, tick < 9 ? 0 : Math.max(0, 32 - tick));
    assert.equal(peer.match.combatants[0].cooldowns[1], 390 - tick);
  }
});

test('an untargetable body is no target for enemies while allies can still reach it', () => {
  const match = new RaidMatch(['abyss', 'hammer', 'rildin', 'longshot']);
  assert.ok(match.actionTargetPoint(2, 0));
  assert.ok(match.cast(0, 2));
  match.step();
  assert.equal(match.actionTargetPoint(2, 0), undefined);
  assert.equal(match.actionTargetPoint(3, 0), undefined);
  // An ally's help is no hostile act: the teammate still finds Abyss.
  assert.ok(match.actionTargetPoint(1, 0));
  // The phase ends with the body targetable again.
  while (match.tick < match.combatants[0].untargetableUntil) match.step();
  assert.ok(match.actionTargetPoint(2, 0));
});
