import assert from 'node:assert/strict';
import test from 'node:test';
import { createPawnAirMovement } from '../../../src/game/pawn/movement/air-movement.ts';
import { createPawnJetJump } from '../../../src/game/pawn/movement/jet-jump.ts';

test('pawn jump and jet settings work without a raid runner or match', () => {
  const movement = createPawnAirMovement(12, 2);
  const pawn = { jumping: 0, air: null, launchDuration: 0, stunned: 0, staggered: 0 };
  assert.ok(movement.createJump().press(pawn, false));
  assert.equal(pawn.jumping, 12);
  assert.equal(movement.fixedHeight(6), 2);
  for (let tick = 0; tick < 12; tick++) movement.advance(pawn);
  assert.equal(pawn.jumping, 0);

  const { behavior, isFiring } = createPawnJetJump(movement, {
    capacity: 4,
    ceiling: 3,
    liftPerTick: 0.25,
    rechargePerTick: 0.5,
  });
  behavior.reset(pawn);
  assert.ok(behavior.press(pawn, true));
  for (let tick = 0; tick < 12 && !isFiring(pawn); tick++) behavior.advance(pawn);
  assert.ok(isFiring(pawn));
  behavior.advance(pawn);
  assert.equal(pawn.jetFuel, 3);
  behavior.release(pawn);
  assert.equal(isFiring(pawn), false);
});
