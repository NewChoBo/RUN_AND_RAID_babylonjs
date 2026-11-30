import { createPawnJetJump } from '../../pawn/movement/jet-jump.ts';
import { raidAirMovement } from './air-movement.ts';

export const JET_CAPACITY = 60;
export const { behavior: raidJetJump, isFiring: isJetFiring } = createPawnJetJump(raidAirMovement, {
  capacity: JET_CAPACITY,
  ceiling: 5,
  liftPerTick: 0.12,
  rechargePerTick: 0.5,
});
