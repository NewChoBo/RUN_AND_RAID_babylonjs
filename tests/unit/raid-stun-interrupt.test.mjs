import assert from 'node:assert/strict';
import test from 'node:test';
import { matchWithRules } from '../raid-rules-fixtures.mjs';
import { daggerReleaseTicks } from '../../src/game/raid/characters/swift/tuning.ts';
import { raidRunnerHeight } from '../../src/game/raid/raid-match.ts';

function battle(hero, version = 40, opponent = 'hammer') {
  const match = matchWithRules([hero, 'alice', opponent, 'jade'], undefined, [], version);
  for (const r of match.runners)
    Object.assign(r, { x: 0, z: 0, brake: 0.4, appliedBrake: 0.4, basic: 1000 });
  const step = (ticks) => {
    for (let i = 0; i < ticks; i++) match.step();
  };
  const stun = () => {
    match.runners[2].rage = 100;
    assert.ok(match.cast(2, 3, 0));
    step(1);
  };
  return { match, caster: match.runners[0], attacker: match.runners[2], step, stun };
}

test('a stun interrupts Emergency Escape at its current height without the landing blast; v39 replays the original landing', () => {
  for (const version of [39, 40]) {
    const { match, caster, attacker, step, stun } = battle('vallet', version);
    assert.ok(match.cast(0, 2));
    step(20);
    const height = raidRunnerHeight(caster, 1);
    const cue = match.actions.find((a) => a.slot === 0 && a.skill === 2);
    stun();
    assert.ok(caster.stunned);
    assert.equal(raidRunnerHeight(caster), height);
    assert.equal(caster.heroView.escapeTicks, version === 40 ? 0 : 39);
    assert.equal(cue.cancelledAt, version === 40 ? match.tick : undefined);
    assert.equal(caster.heroView.firingStacks, 1);
    const hp = attacker.hp;
    step(39);
    assert.equal(raidRunnerHeight(caster), 0);
    assert.equal(attacker.hp === hp, version === 40);
    assert.equal(caster.cooldowns[2], caster.cooldownDurations[2] - match.tick);
  }
});

test('a hit on the throwing tick cancels Swift before release; a later stun keeps the flying dagger', () => {
  for (const [version, hitTick, hits] of [
    [39, daggerReleaseTicks, true],
    [40, daggerReleaseTicks, false],
    [40, daggerReleaseTicks + 1, true],
  ]) {
    const { match, caster, attacker, step, stun } = battle('swift', version);
    attacker.z = 5;
    assert.ok(match.cast(0, 2, 2));
    const cue = match.actions.at(-1);
    step(hitTick - 1);
    stun();
    assert.ok(caster.stunned);
    assert.equal(cue.cancelledAt, hits ? undefined : hitTick);
    assert.equal(!!caster.heroView.trackingDagger, hits);
    step(12);
    assert.equal(caster.heroView.quarry, hits ? 2 : null);
  }
});

test('a real stun ends Full Moon recovery while Moon Dance resists the hit', () => {
  const { match, caster, step, stun } = battle('kaiken');
  assert.ok(match.cast(0, 2));
  step(2);
  assert.ok(match.cast(0, 2));
  const sweep = match.actions.at(-1);
  assert.equal(sweep.phase, 'spin');
  stun();
  assert.ok(caster.stunned);
  assert.equal(caster.heroView.rootedTicks, 0);
  assert.equal(sweep.cancelledAt, match.tick);
  step(caster.stunned);
  caster.rage = 100;
  assert.ok(match.cast(0, 3));
  match.runners[2].cooldowns[3] = 0;
  stun();
  assert.equal(caster.stunned, 0);
  assert.ok(caster.spinTicks);
});

test('stun stops the current Rildin dash and preserves independent slash and stride recasts', () => {
  const { match, caster, step, stun } = battle('rildin');
  assert.ok(match.cast(0, 0));
  assert.ok(match.cast(0, 2, { dx: 1, dz: 0 }));
  const stride = match.actions.at(-1);
  stun();
  assert.ok(caster.stunned);
  assert.equal(caster.dash, null);
  assert.equal(stride.cancelledAt, match.tick);
  assert.equal(caster.heroView.slashes, 1);
  assert.equal(match.cast(0, 0), false);
  step(caster.stunned);
  assert.ok(match.cast(0, 0));
  assert.equal(match.actions.at(-1).comboStep, 2);
  assert.ok(match.cast(0, 2, { dx: -1, dz: 0 }));
  assert.ok(caster.cooldowns[2] > 6);
});

test('silence leaves Emergency Escape running and stun leaves an already placed arrow rain active', () => {
  const escape = battle('vallet', 40, 'alice');
  assert.ok(escape.match.cast(0, 2));
  assert.ok(escape.match.cast(2, 1, 0));
  escape.step(1);
  assert.ok(escape.caster.silenced);
  assert.equal(escape.caster.heroView.escapeTicks, 59);

  const rain = battle('longshot');
  assert.ok(rain.match.cast(0, 1, { x: 0, z: 2 }));
  rain.stun();
  assert.ok(rain.caster.stunned);
  const hp = rain.attacker.hp;
  rain.step(15);
  assert.ok(rain.attacker.hp < hp);
});
