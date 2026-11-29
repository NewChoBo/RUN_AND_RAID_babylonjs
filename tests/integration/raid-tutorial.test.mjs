import assert from 'node:assert/strict';
import test from 'node:test';
import { RaidMatch } from '../../src/game/raid/raid-match.ts';
import { RaidSimulation } from '../../src/game/raid/session/raid-simulation.ts';
import { RaidTutorial } from '../../src/features/raid/tutorial/raid-tutorial.ts';

test('the Hammer tutorial advances through real movement and each distinct practice hit', () => {
  const match = RaidMatch.trainingGround('hammer', undefined, true);
  const solo = new RaidSimulation(match, new Set([0]));
  const [player, dummy] = match.runners;
  const lesson = new RaidTutorial(player);
  const order = (action, payload) => assert.ok(solo.dispatch(0, action, payload));
  function advanceTo(step, ticks = 180) {
    for (let i = 0; i < ticks && lesson.current !== step; i++) {
      solo.step();
      if (lesson.advance(match, 0) === 'basic') match.placeTutorialDummy(0);
    }
    assert.equal(lesson.current, step);
  }

  order('move', { side: 1, brake: 0 });
  advanceTo('walk');
  for (let i = 0; i < 35; i++) {
    solo.step();
    assert.equal(lesson.advance(match, 0), undefined);
  }
  order('move', { side: 0, brake: 0.2, retreat: true });
  for (let i = 0; i < 8; i++) {
    solo.step();
    assert.equal(lesson.advance(match, 0), undefined);
  }
  order('move', { side: 0, brake: 1, retreat: true });
  advanceTo('jump');
  order('move', { side: 0, brake: 0 });
  order('jump');
  advanceTo('basic');
  advanceTo('aim');
  order('cast', { skill: 1, x: dummy.x, z: dummy.z });
  advanceTo('skill');
  order('cast', { skill: 0 });
  advanceTo('ultimate');
  order('cast', { skill: 3, target: dummy.slot });
  advanceTo('complete');
  assert.equal(match.result, null);
  assert.ok(match.training.totalDamage > 0);
  assert.equal(new RaidTutorial(player).current, 'move');
});
