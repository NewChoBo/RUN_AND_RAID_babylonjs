import assert from 'node:assert/strict';
import test from 'node:test';
import {
  quarterViewYaw,
  survivalFieldDirection,
  survivalThirdPersonPose,
  survivalViewDirection,
} from '#presentation/survivors/survival-camera.ts';
import { sanitizePreferences } from '../../src/platform/browser/device/preferences.ts';
import { createSurvivalFieldInput } from '../../src/features/survivors/survival-field-input.ts';

const close = (a, b) => Math.abs(a - b) < 1e-9;

test('the third-person camera stands behind the hero, over its shoulder, looking where it turns', () => {
  const look = { yaw: 0, pitch: 0, shoulder: 1 };
  const { eye, look: at } = survivalThirdPersonPose({ x: 0, z: 0 }, 1.8, 3.5, look);
  assert.ok(eye.z < -4, 'behind, as the hero faces +Z');
  assert.ok(eye.x > 0.5, 'over the right shoulder');
  assert.ok(eye.y > 3.5 + 1.5, 'standing on the ground the hero stands on');
  assert.ok(at.z > 20, 'looking far ahead along its yaw');
  // Turned a quarter, it looks along +X.
  const turned = survivalThirdPersonPose({ x: 0, z: 0 }, 1.8, 0, { ...look, yaw: Math.PI / 2 });
  assert.ok(turned.eye.x < -4 && turned.look.x > 20);
});

test('a wall behind the hero pulls the camera in front of it', () => {
  const look = { yaw: 0, pitch: -0.2, shoulder: 0 };
  // A wall two metres behind the hero.
  const blocked = (from, to) => to.z < -2 && from.z > -2;
  const { eye } = survivalThirdPersonPose({ x: 0, z: 0 }, 1.8, 0, look, blocked);
  assert.ok(eye.z >= -2 && eye.z < -0.8, `in front of the wall at ${eye.z}`);
});

test('movement follows the camera: forward is where the third-person camera looks', () => {
  // At the quarter view's own yaw the two views agree.
  for (const [right, up] of [
    [1, 0],
    [0, 1],
  ]) {
    const quarter = survivalFieldDirection(right, up);
    const third = survivalViewDirection(right, up, quarterViewYaw);
    assert.ok(close(quarter.x, third.x) && close(quarter.z, third.z));
  }
  const input = createSurvivalFieldInput((right, up) => survivalViewDirection(right, up, 0));
  input.press('KeyW');
  const { move } = input.take();
  assert.ok(close(move.x, 0) && close(move.z, 1), 'W walks along +Z when the camera looks there');
  input.shootToward({ x: 1, z: 0 });
  const shot = input.take();
  assert.equal(shot.shoot, true);
  assert.deepEqual(shot.aim, { x: 1, z: 0 });
  input.shootToward(undefined);
  assert.equal(input.take().shoot, false);
});

test('the survival camera setting keeps a valid view and starts in the quarter view', () => {
  assert.equal(sanitizePreferences(null).survivalView, 'quarter');
  assert.equal(sanitizePreferences({ survivalView: 'third' }).survivalView, 'third');
  assert.equal(sanitizePreferences({ survivalView: 'sideways' }).survivalView, 'quarter');
});
