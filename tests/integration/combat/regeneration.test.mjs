import assert from 'node:assert/strict';
import test from 'node:test';
import { heroRegeneration } from '../../../src/content/combat/regeneration.ts';
import { RaidMatch, RAID_HZ } from '../../../src/game/raid/raid-match.ts';
import { HeroPractice } from '../../../src/game/session/hero-practice.ts';
import { sampleRestMist } from '../../../src/presentation/combat/effects/status/status-aura.ts';
import { combatStatusEntries } from '../../../src/presentation/combat/hud/combat-status.ts';

/** Original-style regeneration: always a little, five times faster at rest. docs/architecture/COMBAT.md#피해-계산 */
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
  for (const r of match.combatants) Object.assign(r, { basic: 1e9, x: 0, z: 0 });
  const [hammer] = match.combatants;
  const alice = match.combatants.find((r) => r.hero === 'alice');
  // The last tick Hammer took any hit, shielded or not.
  let lastHurt = 0;
  const step = () => {
    match.step();
    if (match.healthChanges.some((c) => c.target === 0 && c.tick === match.tick))
      lastHurt = match.tick;
  };
  return { match, hammer, alice, step, lastHurt: () => lastHurt };
}
const exactPerSecond = (r) =>
  ((r.stats.hp * heroRegeneration(r.hero).percentPerSecond) / 100) *
  (1 + (r.modifiers.regenPercent ?? 0) / 100);
/** Health stays whole: a second adds the whole HP earned, and the remainder carries over. */
const perSecond = (r) => Math.floor(exactPerSecond(r));

test('a wounded hero regenerates its grade every second, five times faster after five quiet seconds', () => {
  const { match, hammer, step, lastHurt } = field();
  hammer.hp = 400;
  for (let i = 0; i < RAID_HZ; i++) step();
  close(hammer.hp, 400 + perSecond(hammer), 'one second at the base rate');
  assert.equal(hammer.resting, false);
  while (!hammer.resting) step();
  assert.equal(match.tick - lastHurt(), heroRegeneration('hammer').restAfterSeconds * RAID_HZ);
  // A second of rest, unless something strikes in it.
  const before = hammer.hp;
  for (let i = 0; i < RAID_HZ; i++) step();
  if (match.tick - lastHurt() >= heroRegeneration('hammer').restAfterSeconds * RAID_HZ + RAID_HZ)
    assert.ok(
      Math.abs(hammer.hp - before - 5 * exactPerSecond(hammer)) < 1,
      'five times faster at rest, with fractional carry',
    );
  while (!hammer.resting) step();
  assert.ok(combatStatusEntries(match, hammer).some((entry) => entry.label === 'resting'));
  hammer.hp = hammer.stats.hp - 0.01;
  for (let i = 0; i < RAID_HZ; i++) step();
  assert.equal(hammer.hp, hammer.stats.hp, 'never past full');
  step();
  assert.equal(hammer.resting, false, 'nothing to show at full health');
});

test('any hit, even one a shield absorbs, ends the rest and starts the five seconds again', () => {
  const { match, hammer, step } = field();
  hammer.hp = 400;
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
  assert.ok(
    Math.abs(hammer.hp - before - exactPerSecond(hammer)) < 1,
    'back at the base rate, with fractional carry',
  );
});

test('a helmet raises regeneration and Holy Aura lends allies three quarters of Alice’s own', () => {
  const { match, hammer } = field();
  hammer.hp = 400;
  hammer.modifiers = { ...hammer.modifiers, regenPercent: 25 };
  for (let i = 0; i < RAID_HZ; i++) match.step();
  close(hammer.hp - 400, perSecond(hammer), 'with the helmet');
  const { match: paired, hammer: partnered, alice } = field('alice');
  partnered.hp = 400;
  Object.assign(alice, { x: partnered.x + 4, z: partnered.z });
  for (let i = 0; i < RAID_HZ; i++) paired.step();
  close(
    partnered.hp - 400,
    Math.floor(exactPerSecond(partnered) + 0.75 * exactPerSecond(alice)),
    'within 10 m',
  );
});

test('a training dummy keeps its wounds', () => {
  const practice = new HeroPractice('hammer');
  const dummy = practice.match.combatants[1];
  assert.ok(dummy.trainingDummy);
  practice.match.combatants[0].basic = 1e9;
  dummy.hp = dummy.stats.hp / 2;
  for (let i = 0; i < 8 * practice.match.tickRate; i++) {
    const before = dummy.hp;
    practice.match.step();
    assert.ok(dummy.hp <= before);
  }
});

test('health stays whole: a share below one HP waits for the next second', () => {
  const { hammer, step } = field();
  hammer.hp = 400;
  const share = exactPerSecond(hammer);
  assert.ok(!Number.isInteger(share), 'the grade earns a fraction of HP a second');
  // The wagon's lightning strikes at three seconds.
  for (let second = 1; second <= 2; second++) {
    for (let i = 0; i < RAID_HZ; i++) step();
    assert.ok(Number.isInteger(hammer.hp), `whole HP after ${second} s: ${hammer.hp}`);
    assert.equal(hammer.hp, 400 + Math.floor(second * share + 1e-9));
  }
});

test('the resting mist fades in, rises around the hero and fades out after the rest ends', () => {
  assert.equal(sampleRestMist(0, undefined, false), undefined, 'nothing at the first instant');
  const settled = sampleRestMist(2, undefined, false);
  assert.equal(settled.puffs.length, 8);
  assert.ok(
    settled.puffs.some((p) => p.opacity > 0.2),
    'clearly visible beside the body',
  );
  for (const p of settled.puffs) assert.ok(Math.hypot(p.x, p.z) > 0.35 && p.y > 0);
  const fading = sampleRestMist(2, 0.2, false);
  assert.ok(
    Math.max(...fading.puffs.map((p) => p.opacity)) <
      Math.max(...settled.puffs.map((p) => p.opacity)),
  );
  assert.equal(sampleRestMist(2, 1, false), undefined, 'gone after the fade');
  assert.ok(
    sampleRestMist(2, undefined, true).motes.length === 0,
    'reduced motion keeps it still and sparse',
  );
});
