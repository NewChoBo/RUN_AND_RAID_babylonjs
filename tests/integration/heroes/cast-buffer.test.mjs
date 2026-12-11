import assert from 'node:assert/strict';
import test from 'node:test';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';

/** Skill presses during a wind-up or just before a cooldown ends. docs/architecture/COMBAT.md#스킬-입력 */
function arena(hero) {
  const match = new RaidMatch(hero);
  for (const r of match.combatants) r.basic = 999;
  match.combatants[0].rage = 100;
  return match;
}

test('a skill pressed during a cast time waits for the release instead of cancelling it', () => {
  const match = arena('hammer');
  assert.ok(match.cast(0, 0), 'Crush winds up for a third of a second');
  const swing = match.actions.at(-1);
  match.step();
  assert.ok(match.cast(0, 2), 'Whirlwind pressed at the start of the swing is taken');
  assert.equal(match.bufferedCast(0)?.skill, 2);
  while (match.tick < swing.releaseTick) match.step();
  assert.equal(swing.cancelledAt, undefined, 'the swing was not cancelled');
  assert.equal(match.bufferedCast(0), null);
  assert.ok(
    match.actions.some((cue) => cue.skill === 2 && cue.tick === swing.releaseTick),
    'Whirlwind followed on the release tick',
  );
});

test('another skill still cuts a long charge short, except in its last quarter second', () => {
  const early = arena('longshot');
  assert.ok(early.cast(0, 3, 2), 'Piercing Shot charges for a second');
  const charge = early.actions.at(-1);
  early.step();
  assert.ok(early.cast(0, 1, { x: 0, z: 6 }), 'Arrow Rain cuts it short');
  assert.equal(early.bufferedCast(0), null);
  assert.equal(charge.cancelledAt, early.tick);

  const late = arena('longshot');
  assert.ok(late.cast(0, 3, 2));
  const shot = late.actions.at(-1);
  while (shot.releaseTick - late.tick > 5) late.step();
  assert.ok(late.cast(0, 1, { x: 0, z: 6 }), 'pressed a moment before the release');
  assert.equal(late.bufferedCast(0)?.skill, 1);
  while (late.tick < shot.releaseTick) late.step();
  assert.equal(shot.cancelledAt, undefined, 'the charged shot flies');
  assert.equal(late.bufferedCast(0), null, 'and Arrow Rain follows it');
});

test('a held press is dropped once its time runs out or a newer press replaces it', () => {
  const match = arena('froze');
  const [, , target] = match.combatants;
  assert.ok(match.cast(0, 0, target.slot));
  assert.ok(match.cast(0, 1, target.slot));
  assert.ok(match.cast(0, 0, target.slot), 'the latest press replaces the held blink');
  assert.equal(match.bufferedCast(0)?.skill, 0);
  match.combatants[0].heroView.iceCrystals = 0;
  for (let i = 0; i < 20; i++) match.step();
  assert.equal(match.bufferedCast(0), null, 'with no crystal left the held press expires');
});
