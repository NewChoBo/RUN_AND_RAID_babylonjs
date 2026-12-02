import assert from 'node:assert/strict';
import test from 'node:test';
import { CombatTick } from '#game/combat/combat-tick.ts';
import { RaidMatch, raidBrakeAfter, raidRunnerPositionAfter } from '#game/raid/raid-match.ts';
import { moveSurvivor } from '#game/survivors/field-movement.ts';

const rates = [30, 60, 120, 240];
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9);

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
