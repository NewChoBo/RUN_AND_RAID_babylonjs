import assert from 'node:assert/strict';
import test from 'node:test';
import { CombatTick } from '#game/combat/combat-tick.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import { brakeAfter } from '#game/combat/movement/movement-input.ts';
import { RaidMatch, raidRunnerPositionAfter } from '#game/raid/raid-match.ts';
import { advanceAir, startJump } from '#game/combat/movement/air-movement.ts';
import {
  activeJumpTicks,
  leapTravelTicks,
  standardJumpTicks,
} from '#game/combat/movement/air-timing.ts';
import { createRaidRunnerRoster } from '#game/raid/session/raid-runner-roster.ts';
import { raidRespawnTicks, raidRespawnProtectionTicks } from '#game/raid/raid-rules.ts';
import { moveOnField } from '#game/session/field-movement.ts';
import { raidSkillCooldown } from '#game/raid/heroes/hero-catalog.ts';
import { projectileReleaseTicks, skillRecoveryTicks } from '#content/combat/attack-timing.ts';
import { applyAuthoredCrowdControl, slow, stagger } from '#game/combat/crowd-control.ts';

const rates = [30, 60, 120, 240];
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9);

test('cooldowns and measured attack frames keep their duration at higher rates', () => {
  for (const rate of rates) {
    close(raidSkillCooldown('hammer', 0, undefined, rate) / rate, 8);
    close(raidSkillCooldown('magnus', 3, undefined, rate) / rate, 5.5);
    close(projectileReleaseTicks('flare', 0, rate) / rate, 12 / 30);
    close(skillRecoveryTicks('kaiken', 1, rate) / rate, 38 / 30);
    assert.equal(projectileReleaseTicks('vallet', 3, rate), rate);
  }
});

test('raid crowd control keeps delayed slows and stagger protection on the match clock', () => {
  for (const rate of rates) {
    const [runner] = new RaidMatch('hammer').combatants;
    applyAuthoredCrowdControl(runner, [slow(60, 40, 15), stagger(12)], 8, 1, rate);
    close(runner.slows[0].ticks / rate, 2);
    close(runner.slows[0].delay / rate, 0.5);
    close(runner.staggered / rate, 12 / 30);
    close(runner.staggerGuard / rate, (12 + 24) / 30);
  }
});

test('the common combat clock has one immutable rate per instance', () => {
  const noop = () => {};
  const phases = {
    prepare: noop,
    move: noop,
    act: noop,
    beforeContacts: noop,
    projectiles: noop,
    homingShots: noop,
    fields: noop,
    releaseWindups: noop,
    resolveHits: noop,
    finish: noop,
  };
  for (const rate of rates) {
    const clock = new CombatTick(rate, phases);
    for (let i = 0; i < rate; i++) clock.step();
    assert.equal(clock.tick, rate);
    assert.equal(clock.tickRate, rate);
  }
  for (const rate of [0, -30, NaN, Infinity, 30.5])
    assert.throws(() => new CombatTick(rate, phases), /Invalid combat tick rate/);
});

test('jump duration, peak height, jet fuel and respawn windows preserve their real-time units', () => {
  for (const tickRate of [...rates, 45]) {
    const {
      combatants: [runner, jetRunner],
    } = createRaidRunnerRoster(['hammer', 'hof'], [], undefined, tickRate);
    assert.equal(startJump(runner), true);
    const jumpTicks = standardJumpTicks(tickRate);
    close(jumpTicks / tickRate, 22 / 30);
    assert.equal(activeJumpTicks(runner), jumpTicks);
    assert.equal(leapTravelTicks(tickRate), Math.round(tickRate / 2));
    const half = Math.floor(jumpTicks / 2);
    for (let i = 0; i < half; i++) advanceAir(runner);
    close(combatantHeight(runner, jumpTicks / 2 - half), 3.2);
    for (let i = half; i < jumpTicks; i++) advanceAir(runner);
    assert.equal(runner.jumping, 0);

    assert.equal(startJump(jetRunner, true), true);
    let age = 0;
    while (jetRunner.jetFuel === 60 && age++ < tickRate) advanceAir(jetRunner);
    assert.ok(jetRunner.jetFuel < 60);
    const fuel = jetRunner.jetFuel;
    for (let i = 0; i < tickRate; i++) advanceAir(jetRunner);
    close(fuel - jetRunner.jetFuel, 30);

    close(raidRespawnTicks(1, tickRate) / tickRate, 10);
    assert.equal(raidRespawnProtectionTicks(tickRate), Math.round(1.5 * tickRate));
  }
});

test('Vallet E reports its actual jump duration and an active launch takes precedence', () => {
  const match = new RaidMatch(['vallet', 'hammer', 'alice', 'longshot']);
  const [runner] = match.combatants;
  assert.ok(match.cast(0, 2));
  const duration = runner.tickRate * 2;
  assert.equal(runner.jumping, duration);
  assert.equal(activeJumpTicks(runner), duration);
  close(combatantHeight(runner, duration / 2), 3.2);
  assert.equal(activeJumpTicks({ ...runner, launchDuration: 12 }), 12);
  assert.ok(match.cast(0, 2));
  // The recast keeps the elapsed climb and leaves only the fall.
  assert.equal(runner.jumping, Math.round(runner.tickRate * 0.15));
  assert.equal(activeJumpTicks(runner), runner.jumping);
  while (runner.heroView.escapeTicks) match.step();
  assert.equal(activeJumpTicks(runner), standardJumpTicks(runner.tickRate));
});

test('Vallet E climbs fast, hangs at the top, and slams down', () => {
  const match = new RaidMatch(['vallet', 'hammer', 'alice', 'longshot']);
  const [runner] = match.combatants;
  const { tickRate } = runner;
  assert.ok(match.cast(0, 2));
  const heights = [combatantHeight(runner)];
  while (runner.heroView.escapeTicks) {
    match.step();
    heights.push(combatantHeight(runner));
  }
  const top = heights.filter((h) => h >= 3.2 - 1e-9).length / tickRate;
  close(heights.findIndex((h) => h >= 3.2 - 1e-9) / tickRate, 0.4);
  close((heights.length - 1) / tickRate, 2);
  const fall = Math.round(0.15 * tickRate) / tickRate;
  close(top, 2 - 0.4 - fall + 1 / tickRate);
  // The climb slows near the top. The fall speeds up toward the ground.
  const climbed = 0.4 * tickRate;
  assert.ok(heights[1] > heights[climbed] - heights[climbed - 1]);
  assert.ok(heights.at(-2) > heights.at(-3) - heights.at(-2));
});

test('ground movement and brake transitions use elapsed time at every tested rate', () => {
  function travel(tickRate) {
    const [base] = new RaidMatch('hammer').combatants;
    const runner = { ...base, x: 0, z: -4, side: 0.4, brake: 1, tickRate };
    let field = { x: 0, z: 0 };
    for (let i = 0; i < tickRate; i++) {
      if (i === tickRate / 2) runner.brake = 0;
      const next = raidRunnerPositionAfter(runner, 1);
      runner.appliedBrake = brakeAfter(runner, 1);
      Object.assign(runner, next);
      field = moveOnField(field, { x: 1, z: 1 }, 1, tickRate);
    }
    close(Math.hypot(field.x, field.z), 7);
    return runner;
  }
  const reference = travel(30);
  for (const rate of rates.slice(1)) {
    const actual = travel(rate);
    close(actual.x, reference.x);
    close(actual.z, reference.z);
    close(actual.appliedBrake, reference.appliedBrake);
  }
});
