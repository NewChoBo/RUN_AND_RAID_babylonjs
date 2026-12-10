import { RAID_HZ } from '../raid-rules.ts';
import { standardJumpTicks } from '../../combat/movement/air-timing.ts';

export const RAID_JUMP_TICKS = standardJumpTicks(RAID_HZ);
