import assert from 'node:assert/strict';
import test from 'node:test';
import { HeroPractice } from '#game/survivors/hero-practice.ts';
import { createSurvivalPlayerPresentation } from '#presentation/survivors/survival-player-presentation.ts';

test('the survival player frame resolves aim and grounded movement without a renderer', () => {
  const practice = new HeroPractice('longshot');
  const present = createSurvivalPlayerPresentation(
    practice.hero,
    practice.playerSlot,
    { has: () => true, duration: () => 1 },
    (slot, target) => practice.actionTargetPoint(slot, target),
  );
  const player = practice.combatView.runners[practice.playerSlot];
  const frame = {
    view: practice.combatView,
    position: player,
    delta: { x: 0.1, z: 0 },
    height: 0,
    seconds: 2,
    subtick: 0.5,
    aimYaw: 1,
  };

  const grounded = present(frame);
  assert.equal(grounded.yaw, 1);
  assert.deepEqual(grounded.playback?.gait, { clip: 'run', seconds: 2 });
  assert.equal(present({ ...frame, height: 0.2 }).playback, undefined);
  assert.equal(present({ ...frame, delta: { x: 0, z: 0 } }).playback, undefined);
});
