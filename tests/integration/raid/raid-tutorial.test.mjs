import assert from 'node:assert/strict';
import test from 'node:test';
import { combatantHeight } from '../../../src/game/combat/combatant-height.ts';
import { HEROES } from '../../../src/game/heroes/hero-catalog.ts';
import { ROUND_TICKS, WAGON_HP } from '../../../src/game/raid/raid-match.ts';
import { wagonCenter } from '../../../src/game/raid/arena/wagon.ts';
import { RAID_TUTORIAL_MATCH } from '../../../src/content/raid/battle/tutorial-match.ts';
import { RaidTutorial } from '../../../src/game/raid/tutorial/raid-tutorial.ts';

test('the tutorial teaches one control at a time inside a continuous 2v2 wagon match', () => {
  const lesson = new RaidTutorial();
  const { match } = lesson;
  const [player, ally, kaiken, rival] = match.combatants;
  assert.deepEqual(
    match.combatants.map((r) => r.team),
    [0, 0, 1, 1],
  );
  assert.deepEqual(
    match.combatants.map((r) => r.hero),
    [...RAID_TUTORIAL_MATCH.roster],
  );
  assert.equal(match.training, undefined);
  assert.equal(kaiken.hp, RAID_TUTORIAL_MATCH.opponentStats.hp);
  assert.ok(kaiken.stats.basicAttack < HEROES.kaiken.basicAttack);
  const order = (action, payload) => assert.ok(lesson.dispatch(0, action, payload));
  const until = (check, limit = 380) => {
    for (let i = 0; i < limit && !check(); i++) {
      lesson.step();
      assert.equal(lesson.match, match);
    }
    assert.ok(check(), 'Tutorial stalled at ' + lesson.current + ' on tick ' + match.tick);
  };
  const advanceTo = (step) => until(() => lesson.current === step);

  assert.equal(lesson.dispatch(0, 'jump'), false);
  assert.equal(lesson.dispatch(0, 'cast', { skill: 0 }), false);
  assert.equal(lesson.dispatch(ally.slot, 'move', { side: 1, brake: 0 }), false);
  order('move', { side: 1, brake: 1, retreat: true });
  assert.equal(player.brake, 0);
  advanceTo('walk');
  order('move', { side: -1, brake: 1, retreat: true });
  assert.equal(player.side, 0);
  advanceTo('dodge');
  assert.equal(lesson.dispatch(0, 'jump'), false);
  assert.equal(lesson.dispatch(0, 'move', { side: 1, brake: 0 }), false);
  advanceTo('dodgeJump');
  const [slash] = match.projectiles;
  assert.equal(slash.caster, kaiken.slot);
  const frozen = { tick: match.tick, x: slash.x, z: slash.z };
  for (let i = 0; i < 90; i++) lesson.step();
  assert.deepEqual({ tick: match.tick, x: slash.x, z: slash.z }, frozen);
  assert.equal(player.hp, player.stats.hp);
  assert.equal(lesson.dispatch(0, 'jump', false), false);
  assert.equal(lesson.dispatch(0, 'cast', { skill: 1, ...wagonCenter(match.tick) }), false);
  order('jump');
  assert.equal(lesson.current, 'dodgeAir');
  assert.equal(lesson.dispatch(0, 'jump'), false);
  until(() => combatantHeight(player) > slash.attack.flight.contact.maxHeight);
  advanceTo('basic');
  assert.equal(combatantHeight(player), 0);
  assert.equal(player.hp, player.stats.hp);

  advanceTo('aim');
  assert.equal(lesson.dispatch(0, 'cast', { skill: 0 }), false);
  order('cast', { skill: 1, ...wagonCenter(match.tick) });
  advanceTo('skill');
  order('cast', { skill: 0 });
  advanceTo('match');
  assert.ok(match.damage[0] > 0);
  const guidedTick = match.tick;
  assert.equal(match.result, null);
  assert.equal(lesson.controls.skill, 'all');
  order('move', { side: -0.5, brake: 0 });
  until(() =>
    match.actions.some((action) => action.tick > guidedTick && action.slot === rival.slot),
  );
  until(() => match.result !== null, ROUND_TICKS);
  assert.ok(match.tick <= ROUND_TICKS);
  assert.equal(lesson.current, match.result.winner === 1 ? 'defeat' : 'complete');
});

test('losing the wagon match offers a fresh 2v2 without replaying the controls', () => {
  const lesson = new RaidTutorial();
  const old = lesson.match;
  old.damage[1] = WAGON_HP;
  lesson.step();
  assert.equal(old.result.winner, 1);
  assert.equal(lesson.current, 'defeat');
  assert.ok(lesson.retry());
  assert.notEqual(lesson.match, old);
  assert.equal(lesson.current, 'match');
  assert.deepEqual(lesson.match.damage, [0, 0]);
  assert.equal(lesson.match.combatants.length, 4);
  assert.equal(lesson.match.tick, 0);
});
