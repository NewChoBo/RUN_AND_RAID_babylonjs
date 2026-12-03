import assert from 'node:assert/strict';
import test from 'node:test';
import { HeroPractice } from '#game/survivors/hero-practice.ts';
import { createSurvivalPlayerPresentation } from '#presentation/survivors/survival-player-presentation.ts';
import {
  survivalSlimeFrame,
  survivalTargetHit,
} from '#presentation/survivors/survival-actor-frame.ts';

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

  const still = { x: 0, z: 0 };
  practice.step({ move: still, auto: true, shoot: false, jump: false });
  const standingAttack = present({ ...frame, delta: still }).playback;
  assert.equal(standingAttack?.pose?.clip, 'basic');
  assert.equal(standingAttack.plantFeet, true);
  assert.deepEqual(present(frame).playback?.gait, { clip: 'run', seconds: 2 });
});

test('the slime frame supplies the attack tell, clips and visual position outside the renderer', () => {
  const { combatView: view } = new HeroPractice('longshot', 'slime');
  const runner = view.runners[1];
  const clips = { has: () => true, duration: () => 1 };
  const point = { x: 4, z: 9 };
  const attack = { slot: runner.slot, skill: 'basic', tick: 0, releaseTick: 8 };
  const attacking = {
    tick: 4,
    actions: [attack],
    healthChanges: [{ target: runner.slot, amount: -10, tick: 0 }],
  };
  const draw = (view, reducedMotion = false) =>
    survivalSlimeFrame(view, runner, clips, point, 0, reducedMotion);
  const windup = draw(attacking, true);
  assert.deepEqual(windup.position, { ...point, y: 0 });
  assert.equal(windup.yaw, runner.yaw);
  assert.equal(windup.playback.clip, 'Bite_Front');
  assert.equal(windup.playback.seconds, 3.5 / 30);
  assert.ok(Math.abs(windup.tellOpacity - 0.71) < 1e-10);
  assert.equal(draw({ ...attacking, tick: 8 }).tellOpacity, undefined);
  assert.equal(survivalTargetHit(attacking, runner.slot), true);
  assert.equal(survivalTargetHit({ ...attacking, tick: 6 }, runner.slot), false);
  const idle = draw({ tick: 4, actions: [], healthChanges: [] }, true);
  assert.equal(idle.playback.seconds, 0);
  assert.equal(idle.playback.loop, true);
});
