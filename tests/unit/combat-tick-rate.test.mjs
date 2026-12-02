import assert from 'node:assert/strict';
import test from 'node:test';
import { CombatTick } from '#game/combat/combat-tick.ts';
import {
  RaidMatch,
  raidBrakeAfter,
  raidRunnerHeight,
  raidRunnerPositionAfter,
} from '#game/raid/raid-match.ts';
import {
  advanceRaidAir,
  raidJumpTicks,
  RAID_JUMP_BEHAVIOR,
  startRaidJump,
} from '#game/raid/movement/air-movement.ts';
import { raidHeroJump } from '#game/raid/heroes/hero-jump.ts';
import { raidRespawnTicks, raidRespawnProtectionTicks } from '#game/raid/raid-rules.ts';
import { moveSurvivor } from '#game/survivors/field-movement.ts';
import { raidSkillCooldown } from '#game/raid/heroes/hero-catalog.ts';
import { projectileReleaseTicks, skillRecoveryTicks } from '#content/raid/balance/attack-timing.ts';
import { applyCrowdControl, slow, stagger } from '#game/raid/combat/raid-control.ts';

const rates = [30, 60, 120, 240];
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9);

test('cooldowns and measured attack frames keep their duration at higher rates', () => {
  for (const rate of rates) {
    close(raidSkillCooldown('hammer', 0, undefined, rate) / rate, 8);
    close(raidSkillCooldown('magnus', 3, undefined, rate) / rate, 5.5);
    close(projectileReleaseTicks('flare', 0, 66, rate) / rate, 12 / 30);
    close(skillRecoveryTicks('kaiken', 1, rate) / rate, 38 / 30);
    assert.equal(projectileReleaseTicks('vallet', 3, 62, rate), 0);
    assert.equal(projectileReleaseTicks('vallet', 3, 63, rate), rate);
  }
});

test('raid crowd control keeps delayed slows and stagger protection on the match clock', () => {
  for (const rate of rates) {
    const [runner] = new RaidMatch('hammer').runners;
    applyCrowdControl(runner, [slow(60, 40, 15), stagger(12)], 8, 1, rate);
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
  for (const tickRate of rates) {
    const [base] = new RaidMatch('hammer').runners;
    const runner = { ...base, tickRate };
    assert.equal(startRaidJump(runner), true);
    const jumpTicks = raidJumpTicks(tickRate);
    close(jumpTicks / tickRate, 22 / 30);
    for (let i = 0; i < jumpTicks / 2; i++) advanceRaidAir(runner);
    close(raidRunnerHeight(runner), 3.2);
    for (let i = jumpTicks / 2; i < jumpTicks; i++) advanceRaidAir(runner);
    assert.equal(runner.jumping, 0);

    const jet = raidHeroJump('hof', tickRate);
    runner[RAID_JUMP_BEHAVIOR] = jet;
    jet.reset(runner);
    assert.equal(startRaidJump(runner, true), true);
    let age = 0;
    while (runner.jetFuel === 60 && age++ < tickRate) advanceRaidAir(runner);
    assert.ok(runner.jetFuel < 60);
    const fuel = runner.jetFuel;
    for (let i = 0; i < tickRate; i++) advanceRaidAir(runner);
    close(fuel - runner.jetFuel, 30);

    close(raidRespawnTicks(1, tickRate) / tickRate, 10);
    close(raidRespawnProtectionTicks(tickRate) / tickRate, 1.5);
  }
});

test('ground movement and brake transitions use elapsed time at every tested rate', () => {
  function travel(tickRate) {
    const [base] = new RaidMatch('hammer').runners;
    const runner = { ...base, x: 0, z: -4, side: 0.4, brake: 1, tickRate };
    let field = { x: 0, z: 0 };
    for (let i = 0; i < tickRate; i++) {
      if (i === tickRate / 2) runner.brake = 0;
      const next = raidRunnerPositionAfter(runner, 1);
      runner.appliedBrake = raidBrakeAfter(runner, 1);
      Object.assign(runner, next);
      field = moveSurvivor(field, { x: 1, z: 1 }, 1, tickRate);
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
