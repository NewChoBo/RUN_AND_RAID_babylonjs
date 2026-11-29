import assert from 'node:assert/strict';
import test from 'node:test';
import { HEROES, RaidMatch, raidRunnerHeight } from '../../src/game/raid/raid-match.ts';
import { RAID_TUTORIAL_DUEL } from '../../src/content/raid/battle/tutorial-duel.ts';
import { RaidSimulation } from '../../src/game/raid/session/raid-simulation.ts';
import {
  RaidTutorial,
  raidTutorialInputMode,
} from '../../src/features/raid/tutorial/raid-tutorial.ts';

test('the tutorial pauses an actual Crescent Moon, teaches the jump and lets the player retry and win the duel', () => {
  const practice = RaidMatch.trainingGround('hammer', undefined, true);
  let match = practice;
  let solo = new RaidSimulation(match, new Set([0]));
  const [player, dummy] = match.runners;
  const lesson = new RaidTutorial(player);
  const order = (action, payload) => assert.ok(solo.dispatch(0, action, payload));

  function startDuel(guided) {
    match = RaidMatch.tutorialDuel(undefined, guided);
    solo = new RaidSimulation(match, new Set([0]));
  }
  function step() {
    if (lesson.frozen) return;
    lesson.beforeTick(solo, 0);
    solo.step();
    const next = lesson.advance(match, 0);
    if (next === 'basic') match.placeTutorialDummy(0);
    if (next === 'dodge') startDuel(true);
    if (next === 'duel') match.startTutorialFight();
  }
  function until(check, ticks = 360) {
    for (let i = 0; i < ticks && !check(); i++) step();
    assert.ok(check(), `Tutorial stalled at ${lesson.current} on tick ${match.tick}`);
  }
  const advanceTo = (goal) => until(() => lesson.current === goal);

  order('move', { side: 1, brake: 0 });
  advanceTo('walk');
  order('move', { side: 0, brake: 0.2, retreat: true });
  for (let i = 0; i < 8; i++) {
    step();
    assert.equal(lesson.current, 'walk');
  }
  order('move', { side: 0, brake: 1, retreat: true });
  advanceTo('basic');
  order('move', { side: 0, brake: 0 });
  advanceTo('aim');
  order('cast', { skill: 1, x: dummy.x, z: dummy.z });
  advanceTo('skill');
  order('cast', { skill: 0 });
  advanceTo('ultimate');
  order('cast', { skill: 3, target: dummy.slot });
  advanceTo('dodge');
  assert.ok(practice.training.totalDamage > 0);
  assert.equal(raidTutorialInputMode(lesson.current), 'blocked');
  assert.ok(lesson.locksCombat);
  assert.equal(
    lesson.resumeWithJump(() => assert.fail('Jumping too early should be locked')),
    undefined,
  );

  const [trainee, rival] = match.runners;
  assert.equal(rival.hero, 'kaiken');
  assert.notEqual(trainee.team, rival.team);
  assert.equal(rival.hp, RAID_TUTORIAL_DUEL.opponentStats.hp);
  assert.ok(
    rival.stats.power < HEROES.kaiken.power && rival.stats.basicAttack < HEROES.kaiken.basicAttack,
  );
  advanceTo('dodgeJump');
  assert.equal(raidTutorialInputMode(lesson.current), 'jump');
  const [slash] = match.projectiles;
  const frozen = { tick: match.tick, x: slash.x, z: slash.z };
  for (let i = 0; i < 90; i++) step();
  assert.deepEqual({ tick: match.tick, x: slash.x, z: slash.z }, frozen);
  assert.equal(trainee.hp, trainee.stats.hp);
  assert.equal(
    lesson.resumeWithJump(() => false),
    undefined,
  );
  assert.ok(lesson.frozen);
  assert.equal(
    lesson.resumeWithJump(() => solo.dispatch(0, 'jump')),
    'dodgeAir',
  );
  until(() => raidRunnerHeight(trainee) > slash.attack.flight.contact.maxHeight);
  assert.equal(lesson.current, 'dodgeAir');
  assert.equal(raidTutorialInputMode(lesson.current), 'blocked');
  advanceTo('duel');
  assert.equal(raidRunnerHeight(trainee), 0);
  assert.equal(trainee.hp, trainee.stats.hp);
  assert.ok(!lesson.locksCombat);
  assert.equal(raidTutorialInputMode(lesson.current), 'normal');

  // Miss the next jump and lose to the real attack before retrying the fight.
  trainee.hp = 1;
  trainee.basic = 999;
  advanceTo('defeat');
  assert.ok(trainee.respawn > 0);
  assert.ok(lesson.retry());
  startDuel(false);
  assert.equal(lesson.current, 'duel');
  const [fighter, opponent] = match.runners;
  assert.equal(fighter.hp, fighter.stats.hp);
  assert.equal(opponent.hp, opponent.stats.hp);
  assert.equal(match.projectiles.length, 0);
  assert.equal(match.hazard, null);

  order('cast', { skill: 1, x: opponent.x, z: opponent.z });
  until(() => !fighter.leap);
  order('cast', { skill: 0 });
  until(() => opponent.hp < opponent.stats.hp / 2);
  advanceTo('complete');
  assert.equal(fighter.kills, 1);
  assert.ok(opponent.respawn > 0);
  assert.equal(match.result, null);
  assert.ok(!lesson.retry());
});
