import assert from 'node:assert/strict';
import test from 'node:test';
import { castGauge } from '#presentation/combat/hud/cast-gauge.ts';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';

function lineup(heroes) {
  const match = new RaidMatch(heroes);
  for (const runner of match.combatants) runner.basic = 999;
  Object.assign(match.combatants[0], { x: 0, z: -15 });
  Object.assign(match.combatants[2], { x: 0, z: -9 });
  return match;
}

test('the cast gauge fills over a windup and is gone the tick the skill is released', () => {
  const match = lineup(['vallet', 'jade', 'flare', 'bastion']);
  assert.equal(castGauge(match, 0), undefined);
  assert.ok(match.cast(0, 0, 2));
  const release = match.actions[0].releaseTick;
  assert.deepEqual(castGauge(match, 0), {
    skill: 0,
    fraction: 0,
    remainingSeconds: release / match.tickRate,
  });
  assert.equal(castGauge(match, 1), undefined);
  let last = 0;
  while (match.tick < release - 1) {
    match.step();
    const gauge = castGauge(match, 0);
    assert.equal(gauge.fraction, match.tick / release);
    assert.ok(gauge.fraction > last);
    assert.equal(gauge.remainingSeconds, (release - match.tick) / match.tickRate);
    last = gauge.fraction;
  }
  // Between two ticks it keeps filling instead of stepping.
  assert.equal(castGauge(match, 0, 0.5).fraction, (match.tick + 0.5) / release);
  match.step();
  assert.equal(match.homingShots.length, 1);
  assert.equal(castGauge(match, 0), undefined);
});

test('a broken windup empties the gauge at once', () => {
  const match = lineup(['froze', 'jade', 'flare', 'bastion']);
  const [caster] = match.combatants;
  caster.rage = 100;
  assert.ok(match.cast(0, 3));
  match.step();
  match.step();
  assert.equal(castGauge(match, 0).skill, 3);
  caster.stunned = 30;
  match.step();
  assert.notEqual(match.actions[0].cancelledAt, undefined);
  assert.equal(castGauge(match, 0), undefined);
});

test('a skill that goes off at once, a basic attack and a fallen caster show no gauge', () => {
  const match = lineup(['flare', 'jade', 'vallet', 'bastion']);
  assert.ok(match.cast(0, 1));
  assert.equal(castGauge(match, 0), undefined);
  const basics = lineup(['vallet', 'jade', 'flare', 'bastion']);
  basics.combatants[0].basic = 0;
  basics.step();
  assert.equal(basics.actions.at(-1).skill, 'basic');
  assert.equal(castGauge(basics, 0), undefined);
  const fallen = lineup(['vallet', 'jade', 'flare', 'bastion']);
  assert.ok(fallen.cast(0, 0, 2));
  fallen.combatants[0].respawn = 60;
  assert.equal(castGauge(fallen, 0), undefined);
});
