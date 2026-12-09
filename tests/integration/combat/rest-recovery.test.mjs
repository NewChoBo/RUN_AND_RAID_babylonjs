import assert from 'node:assert/strict';
import test from 'node:test';
import { heroRestRecovery } from '../../../src/content/combat/rest-recovery.ts';
import { RaidMatch, RAID_HZ } from '../../../src/game/raid/raid-match.ts';
import { HeroPractice } from '../../../src/game/survivors/hero-practice.ts';

/** A hero that goes without damage slowly recovers. docs/architecture/DAMAGE.md */
const wait = heroRestRecovery.afterSeconds * RAID_HZ;
const share = (hero) => Math.round((hero.stats.hp * heroRestRecovery.percentPerSecond) / 100);

/** Step `match`, recording the last tick `slot` took damage and every rise in its health. */
function watch(match, slot, ticks, onStep = () => {}) {
  const hero = match.runners[slot];
  let lastHurt = 0;
  const rises = [];
  for (let i = 0; i < ticks; i++) {
    const before = hero.hp;
    onStep(i);
    match.step();
    for (const change of match.healthChanges)
      if (
        change.tick === match.tick &&
        change.target === slot &&
        (change.amount < 0 || (change.absorbed ?? 0) > 0)
      )
        lastHurt = match.tick;
    if (hero.hp > before) rises.push({ tick: match.tick, rise: hero.hp - before, lastHurt });
  }
  return rises;
}

test('a hero that takes no damage for five seconds regains a share of its health each second', () => {
  const match = new RaidMatch(['hammer', 'jade', 'rend', 'longshot']);
  for (const r of match.runners) r.basic = 1e9;
  const hero = match.runners[0];
  assert.ok(match.cast(2, 1, 0), 'Rend strikes Hammer');
  const rises = watch(match, 0, 20 * RAID_HZ);
  assert.ok(rises.length >= 2, 'health came back');
  for (const [i, { tick, rise, lastHurt }] of rises.entries()) {
    assert.ok(lastHurt > 0, 'after the strike');
    assert.equal(
      tick - lastHurt,
      wait + i * RAID_HZ,
      'five seconds after the last hit, then each second',
    );
    assert.ok(rise <= share(hero));
  }
  assert.equal(
    match.healthChanges.filter((change) => change.target === 0 && change.amount > 0).length,
    0,
    'quietly: no heal number or sound',
  );
  assert.ok(hero.hp <= hero.stats.hp);
});

test('a hit the shield absorbs still breaks the rest', () => {
  const match = new RaidMatch(['hammer', 'jade', 'rend', 'longshot']);
  for (const r of match.runners) r.basic = 1e9;
  const hero = match.runners[0];
  hero.hp = hero.stats.hp / 2;
  const rises = watch(match, 0, wait + 2 * RAID_HZ, (i) => {
    if (i !== wait - 10) return;
    hero.shield = 10000;
    assert.ok(match.cast(2, 1, 0), 'a strike the shield takes');
  });
  assert.ok(rises.every(({ tick, lastHurt }) => lastHurt === 0 || tick - lastHurt >= wait));
  assert.equal(rises.length, 0, 'the absorbed hit restarted the five seconds');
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
