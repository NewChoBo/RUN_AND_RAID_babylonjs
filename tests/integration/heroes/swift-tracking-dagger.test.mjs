import assert from 'node:assert/strict';
import test from 'node:test';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import { championDamage } from '../../../src/content/combat/hero-defenses.ts';
import { daggerReleaseTicks } from '../../../src/game/heroes/swift/tuning.ts';
import { RaidMatch, RAID_HZ, WAGON } from '../../../src/game/raid/raid-match.ts';
import { trackingDaggerDraws } from '#presentation/combat/effects/motion/tracking-dagger-draws.ts';
import { advance } from '../../support/match.mjs';

function practice() {
  const match = new RaidMatch(['swift', 'rime', 'rildin', 'rime']);
  for (const [slot, r] of match.combatants.entries())
    Object.assign(r, { basic: 1000, brake: 0.4, x: slot % 2 ? 2 : 0, z: slot < 2 ? 0 : 7 });
  return match;
}

test('the archived runner with a borrowed kit keeps its instant mark', () => {
  const match = new RaidMatch(['silurian', 'rime', 'rildin', 'kali']);
  const [caster, , enemy] = match.combatants;
  Object.assign(caster, { x: 0, z: 0 });
  Object.assign(enemy, { x: 0, z: 7 });
  assert.ok(match.cast(0, 2, 2));
  assert.equal(caster.heroView.trackingDagger, null);
  match.step();
  assert.equal(caster.heroView.quarry, 2);
});

test('tracking dagger follows only the selected target and starts the five-second mark on impact', () => {
  const match = practice(),
    [caster, , target, other] = match.combatants;
  assert.equal(match.cast(0, 2, 1), false);
  target.z = 13;
  assert.equal(match.cast(0, 2, 2), false);
  target.z = 7;
  const hp = target.hp,
    otherHp = other.hp;
  assert.ok(match.cast(0, 2, 2));
  advance(match, daggerReleaseTicks);
  const shot = caster.heroView.trackingDagger;
  assert.ok(shot);
  assert.equal(target.hp, hp);
  assert.equal(caster.heroView.quarry, null);
  other.z = 3;
  other.x = 0;
  target.x = 3;
  advance(match, 1);
  assert.ok(shot.x > 0);
  assert.equal(target.hp, hp);
  advance(match, 1);
  target.x = 1.5;
  while (caster.heroView.trackingDagger) match.step();
  assert.equal(target.hp, hp - championDamage(target.hero, 'physical', 80));
  assert.equal(other.hp, otherHp);
  assert.equal(caster.lastStrike, 2);
  assert.equal(caster.heroView.quarry, 2);
  advance(match, 5 * RAID_HZ - 1);
  assert.equal(caster.heroView.quarry, 2);
  match.step();
  assert.equal(caster.heroView.quarry, null);
});

test('deflection, interruption during the throw and deaths leave no stray mark', () => {
  for (const outcome of ['block', 'windup', 'target knockout', 'caster knockout']) {
    const match = practice(),
      [caster, , target] = match.combatants;
    assert.ok(match.cast(0, 2, 2));
    if (outcome === 'windup') caster.stunned = 3;
    else {
      advance(match, daggerReleaseTicks + 1);
      assert.ok(caster.heroView.trackingDagger);
      if (outcome === 'block') assert.ok(match.cast(2, 1));
      if (outcome === 'target knockout') {
        target.hp = 1;
        assert.ok(match.cast(1, 1, 2));
      }
      if (outcome === 'caster knockout') {
        caster.hp = 1;
        assert.ok(match.cast(3, 1, 0));
      }
    }
    advance(match, 20);
    assert.equal(caster.heroView.trackingDagger, null, outcome);
    assert.equal(caster.heroView.quarry, null, outcome);
  }
});

test('released dagger flies point first and disappears at wagon impact and on rematch', () => {
  const draw = (match, subtick) =>
    trackingDaggerDraws({
      view: match,
      subtick,
      positions: match.combatants,
      height: () => 0,
      camera: { eye: { x: 0, y: 10, z: -10 }, look: { x: 0, y: 0, z: 0 } },
      reducedMotion: false,
      objectiveContact: raidEffectSpace.objectiveContact,
    });
  const blade = (match, subtick = 0) => draw(match, subtick).find(({ shape }) => shape === 'cone');
  const match = practice(),
    [caster] = match.combatants;
  assert.ok(match.cast(0, 2, 'wagon'));
  assert.equal(blade(match), undefined);
  advance(match, daggerReleaseTicks);
  const { trackingDagger: shot } = caster.heroView;
  const leaving = blade(match).center;
  assert.deepEqual([leaving.x, leaving.z], [shot.x, shot.z]);
  // Blade, guard and grip, the point leading towards the wagon.
  assert.deepEqual(
    draw(match, 0).map(({ shape }) => shape),
    ['cone', 'box', 'cylinder'],
  );
  assert.ok(draw(match, 0)[2].center.z < leaving.z);
  advance(match, 2);
  const flying = blade(match, 0.4).center;
  assert.ok(flying.z > leaving.z && flying.z < WAGON.z);
  assert.equal(draw(practice(), 0).length, 0);
  while (caster.heroView.trackingDagger) match.step();
  assert.equal(draw(match, 0).length, 0);
  assert.equal(caster.heroView.quarry, 'wagon');
});
