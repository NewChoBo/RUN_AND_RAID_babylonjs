import assert from 'node:assert/strict';
import test from 'node:test';
import { daggerReleaseTicks } from '../../../src/game/heroes/swift/tuning.ts';
import { combatantHeight } from '../../../src/game/combat/combatant-height.ts';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { stun as stunEffect } from '../../../src/game/combat/crowd-control.ts';

function battle(hero, opponent = 'flare') {
  const match = new RaidMatch([hero, 'alice', opponent, 'jade']);
  for (const r of match.combatants)
    Object.assign(r, { x: 0, z: 0, brake: 0.4, appliedBrake: 0.4, basic: 1000 });
  const step = (ticks) => {
    for (let i = 0; i < ticks; i++) match.step();
  };
  const stun = () => {
    match.enqueueHit({
      from: 2,
      target: caster.slot,
      skill: 3,
      amount: 28,
      rule: { control: [stunEffect(45)] },
    });
    step(1);
  };
  const caster = match.combatants[0];
  return { match, caster, attacker: match.combatants[2], step, stun };
}

test('a stun interrupts Emergency Escape at its current height without the landing blast', () => {
  const { match, caster, attacker, step, stun } = battle('vallet');
  assert.ok(match.cast(0, 2));
  step(20);
  const height = combatantHeight(caster, 1);
  const cue = match.actions.find((a) => a.slot === 0 && a.skill === 2);
  stun();
  assert.ok(caster.stunned);
  assert.equal(combatantHeight(caster), height);
  assert.equal(caster.heroView.escapeTicks, 0);
  assert.equal(cue.cancelledAt, match.tick);
  assert.equal(caster.heroView.firingStacks, 1);
  const hp = attacker.hp;
  step(39);
  assert.equal(combatantHeight(caster), 0);
  assert.equal(attacker.hp, hp);
  assert.equal(caster.cooldowns[2], caster.cooldownDurations[2] - match.tick);
});

test('a hit on the throwing tick cancels Swift before release; a later stun keeps the flying dagger', () => {
  for (const [hitTick, hits] of [
    [daggerReleaseTicks, false],
    [daggerReleaseTicks + 1, true],
  ]) {
    const { match, caster, attacker, step, stun } = battle('swift');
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
  stun();
  assert.equal(caster.stunned, 0);
  assert.ok(caster.spinTicks);
});

test('stun stops the current Rildin dash and preserves independent slash and stride recasts', () => {
  const { match, caster, step, stun } = battle('rildin');
  assert.ok(match.cast(0, 0));
  assert.ok(match.move(0, 1, 0));
  assert.ok(match.cast(0, 2));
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
  assert.ok(match.move(0, -1, 0));
  assert.ok(match.cast(0, 2));
  assert.ok(caster.cooldowns[2] > 6);
});

test('silence leaves Emergency Escape running and stun leaves an already placed arrow rain active', () => {
  const escape = battle('vallet', 'alice');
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
