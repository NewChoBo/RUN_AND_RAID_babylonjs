import { RAID_FRONT_Z } from '#game/raid/movement/runner-motion.ts';
import { RaidMatch } from '#game/raid/raid-match.ts';
import type { FxArena } from '../../shop/fx-review/fx-arena.ts';

/** The raid match the shop's FX review measures skills in. */
export const raidFxArena: FxArena = {
  frontZ: RAID_FRONT_Z,
  createMatch: (lineup, stats) => new RaidMatch(lineup, undefined, [], stats),
};
