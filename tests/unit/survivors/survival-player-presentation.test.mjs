import assert from 'node:assert/strict';
import test from 'node:test';
import { HeroPractice } from '#game/survivors/hero-practice.ts';
import { createFieldPlayerPresentation } from '#presentation/actors/field-player-presentation.ts';
import {
  survivalSlimeFrame,
  survivalTargetHit,
} from '#presentation/survivors/survival-actor-frame.ts';

test('the survival player frame resolves aim and grounded movement without a renderer', () => {
  const practice = new HeroPractice('longshot');
  const present = createFieldPlayerPresentation(
    practice.hero,
    practice.playerSlot,
    { has: () => true, duration: () => 1 },
    (slot, target) => practice.actionTargetPoint(slot, target),
  );
  const player = practice.combatView.combatants[practice.playerSlot];
  const frame = {
    view: practice.combatView,
    position: player,
    delta: { x: 0.1, z: 0 },
    seconds: 2,
    subtick: 0.5,
    aimYaw: 1,
  };

  const grounded = present(frame);
  assert.equal(grounded.yaw, 1);
  assert.deepEqual(grounded.playback?.gait, { clip: 'run', seconds: 2 });
  // On a ledge or a crate the legs still run: the body stands on its ground there.
  player.floor = 3.5;
  assert.deepEqual(present(frame).playback?.gait, { clip: 'run', seconds: 2 });
  player.floor = 0;
  assert.equal(present({ ...frame, delta: { x: 0, z: 0 } }).playback, undefined);

  const still = { x: 0, z: 0 };
  practice.step({ move: still, auto: true, shoot: false, jump: false });
  const standingAttack = present({ ...frame, delta: still }).playback;
  assert.equal(standingAttack?.pose?.clip, 'basic');
  assert.equal(standingAttack.plantFeet, true);
  assert.deepEqual(present(frame).playback?.gait, { clip: 'run', seconds: 2 });
  // In the air they do not.
  practice.step({ move: still, auto: false, shoot: false, jump: true });
  practice.step({ move: still, auto: false, shoot: false, jump: false });
  assert.equal(present(frame).playback?.gait, undefined);
});

test('Magnus keeps the shields and body in one attack pose while standing or moving', () => {
  for (const shieldMode of [false, true]) {
    for (const [skill, clip] of [
      ['basic', shieldMode ? 'shieldBasic' : 'basic'],
      [0, 'pulse'],
      [1, 'bolt'],
      [2, 'field'],
      [3, 'fury'],
    ]) {
      // Shield Q is a dash with its own entry and running loop.
      if (shieldMode && skill === 0) continue;
      const practice = new HeroPractice('magnus');
      const view = practice.combatView;
      const slot = practice.playerSlot;
      const runner = view.combatants[slot];
      const present = createFieldPlayerPresentation(
        practice.hero,
        slot,
        { has: () => true, duration: () => 1 },
        () => undefined,
      );
      const point = { x: runner.x, z: runner.z };
      const cue = { id: 1, slot, tick: 0, skill, from: point, to: point };
      const combatants = view.combatants.map((actor) =>
        actor.slot === slot ? { ...actor, heroView: { ...actor.heroView, shieldMode } } : actor,
      );
      for (const delta of [
        { x: 0, z: 0 },
        { x: 0.1, z: 0 },
      ]) {
        const { playback } = present({
          view: { ...view, tick: 4, actions: [cue], combatants },
          position: point,
          delta,
          height: 0,
          seconds: 4 / runner.tickRate,
          subtick: 0,
        });
        assert.equal(playback?.pose?.clip, clip);
        assert.equal(playback.plantFeet, undefined);
        assert.equal(playback.gait, undefined);
      }
    }
  }
});

test('the slime frame supplies the attack tell, clips and visual position outside the renderer', () => {
  const { combatView: view } = new HeroPractice('longshot', 'slime');
  const runner = view.combatants[1];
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
