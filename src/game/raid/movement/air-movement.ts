import { RAID_HZ } from '../raid-rules.ts';
import { standardJumpTicks } from '../../combat/movement/air-timing.ts';
import { combatAirMovementAt } from '../../combat/combatant-height.ts';

export const RAID_JUMP_TICKS = standardJumpTicks(RAID_HZ);
export const raidAirMovement = combatAirMovementAt(RAID_HZ);
export const {
  createJump: createRaidJump,
  fixedHeight: jumpHeight,
  startFall: startRaidFall,
} = raidAirMovement;
