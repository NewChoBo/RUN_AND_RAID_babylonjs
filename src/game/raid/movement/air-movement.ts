import { RAID_HZ } from '../raid-rules.ts';
import { PAWN_JUMP_BEHAVIOR as RAID_JUMP_BEHAVIOR } from '../../pawn/movement/air-movement.ts';
import { standardJumpTicks } from '../../combat/air-timing.ts';
import { combatAirMovementAt as raidAirMovementAt } from '../../combat/combatant-height.ts';

export {
  advanceAir as advanceRaidAir,
  canPressJump,
  hasAirJump,
  isJetFiring,
  startJump as startRaidJump,
} from '../../combat/air-movement.ts';

export const RAID_JUMP_TICKS = standardJumpTicks(RAID_HZ);
export { RAID_JUMP_BEHAVIOR };
export const raidAirMovement = raidAirMovementAt(RAID_HZ);
export { raidAirMovementAt };
export const {
  createJump: createRaidJump,
  fixedHeight: jumpHeight,
  startFall: startRaidFall,
} = raidAirMovement;
