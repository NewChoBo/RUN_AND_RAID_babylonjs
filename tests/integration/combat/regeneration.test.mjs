import assert from 'node:assert/strict';
import test from 'node:test';
import { heroRegeneration } from '../../../src/content/combat/regeneration.ts';
import { RaidMatch, RAID_HZ } from '../../../src/game/raid/raid-match.ts';
import { HeroPractice } from '../../../src/game/survivors/hero-practice.ts';
import { healthBarLook, healthMeter } from '../../../src/presentation/combat/hud/health-display.ts';
import { combatStatusEntries } from '../../../src/presentation/combat/hud/combat-status.ts';

/** Original-style regeneration: always a little, five times faster at rest. docs/architecture/DAMAGE.md */
const close = (actual, expected, message) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${message}: ${actual} vs ${expected}`);

/** Hammer with Alice as a partner, or with her on the other team, out of Holy Aura's reach. */
function field(partner = 'longshot') {
  const match = new RaidMatch([
    'hammer',
    partner,
    'rend',
    partner === 'alice' ? 'longshot' : 'alice',
  ]);
  for (const r of match.runners) Object.assign(r, { basic: 1e9, x: 0, z: 0 });
  const [hammer] = match.runners;
  const alice = match.runners.find((r) => r.hero === 'alice');
  // The last tick Hammer took any hit, shielded or not.
  let lastHurt = 0;
  const step = () => {
    match.step();
    if (match.healthChanges.some((c) => c.target === 0 && c.tick === match.tick))
      lastHurt = match.tick;
  };
  return { match, hammer, alice, step, lastHurt: () => lastHurt };
}
const perSecond = (r) =>
  ((r.stats.hp * heroRegeneration(r.hero).percentPerSecond) / 100) *
  (1 + (r.modifiers.regenPercent ?? 0) / 100);

test('a wounded hero regenerates its grade every second, five times faster after five quiet seconds', () => {
  const { match, hammer, step, lastHurt } = field();
  hammer.hp = 50;
  for (let i = 0; i < RAID_HZ; i++) step();
  close(hammer.hp, 50 + perSecond(hammer), 'one second at the base rate');
  assert.equal(hammer.resting, false);
  while (!hammer.resting) step();
  assert.equal(match.tick - lastHurt(), heroRegeneration('hammer').restAfterSeconds * RAID_HZ);
  // A second of rest, unless something strikes in it.
  const before = hammer.hp;
  for (let i = 0; i < RAID_HZ; i++) step();
  if (match.tick - lastHurt() >= heroRegeneration('hammer').restAfterSeconds * RAID_HZ + RAID_HZ)
    close(hammer.hp - before, 5 * perSecond(hammer), 'five times faster at rest');
  while (!hammer.resting) step();
  const look = healthBarLook(healthMeter(hammer, match.tick), true);
  assert.ok(look.accents?.bottom?.includes('#7fe39a'), 'the bar shows the faster rate');
  assert.ok(combatStatusEntries(match, hammer).some((entry) => entry.label === 'resting'));
  hammer.hp = hammer.stats.hp - 0.01;
  for (let i = 0; i < RAID_HZ; i++) step();
  assert.equal(hammer.hp, hammer.stats.hp, 'never past full');
  step();
  assert.equal(hammer.resting, false, 'nothing to show at full health');
});

test('any hit, even one a shield absorbs, ends the rest and starts the five seconds again', () => {
  const { match, hammer, step } = field();
  hammer.hp = 50;
  while (!hammer.resting) step();
  hammer.shield = 10000;
  assert.ok(match.cast(2, 1, 0), 'Rend strikes into the shield');
  while (!match.healthChanges.some((c) => c.target === 0 && c.tick === match.tick)) match.step();
  assert.equal(hammer.resting, false);
  // Regeneration counts whole seconds from the hit; Rend may strike again within them.
  let hitAt = match.tick;
  let before = hammer.hp;
  while (match.tick - hitAt < RAID_HZ) {
    match.step();
    if (match.healthChanges.some((c) => c.target === 0 && c.tick === match.tick)) {
      hitAt = match.tick;
      before = hammer.hp;
    } else if (match.tick - hitAt < RAID_HZ)
      assert.equal(hammer.hp, before, 'nothing within the second');
  }
  close(hammer.hp - before, perSecond(hammer), 'back at the base rate');
});

test('a helmet raises regeneration and Holy Aura lends allies three quarters of Alice’s own', () => {
  const { match, hammer } = field();
  hammer.hp = 50;
  hammer.modifiers = { ...hammer.modifiers, regenPercent: 25 };
  for (let i = 0; i < RAID_HZ; i++) match.step();
  close(hammer.hp - 50, perSecond(hammer), 'with the helmet');
  const { match: paired, hammer: partnered, alice } = field('alice');
  partnered.hp = 50;
  Object.assign(alice, { x: partnered.x + 4, z: partnered.z });
  for (let i = 0; i < RAID_HZ; i++) paired.step();
  close(partnered.hp - 50, perSecond(partnered) + 0.75 * perSecond(alice), 'within 10 m');
});

test('a training dummy keeps its wounds', () => {
  const practice = new HeroPractice('hammer');
  const dummy = practice.match.runners[1];
  assert.ok(dummy.trainingDummy);
  practice.match.runners[0].basic = 1e9;
  dummy.hp = dummy.stats.hp / 2;
  for (let i = 0; i < 8 * practice.match.tickRate; i++) {
    const before = dummy.hp;
    practice.match.step();
    assert.ok(dummy.hp <= before);
  }
});
