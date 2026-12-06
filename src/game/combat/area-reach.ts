import type { CombatantView } from './combat-state.ts';
import { combatantHeight } from './combatant-height.ts';
import { feetHeight } from './combat-floor.ts';
import { isAirborne } from './movement/air-timing.ts';
import { areaHeightReach } from './combat-ground.ts';

/**
 * How an area attack meets bodies at different heights (docs/architecture/DAMAGE.md#범위와-높이).
 * On flat ground with no heights every kind but `floor` and `rise` reaches every body in the area.
 */
export type AreaReach =
  /** Bursts at a point: bodies whose feet are within `areaHeightReach` of the ground there. */
  | 'burst'
  /** Falls from the sky in a column: every body inside it, on any ground and however high. */
  | 'sky'
  /** Rises from the ground under each body: bodies no higher than `riseHeight` above their own. */
  | 'rise'
  /** Runs along the ground: bodies touching it at the level of the area's centre, not in the air. */
  | 'floor';

/** How high an attack rising from the ground reaches above the ground a body stands on. */
export const riseHeight = 2;
/** How far above or below the centre's ground a floor-bound attack still runs: one step. */
export const floorReach = 0.45;

/** The footprint on terrain includes ground within this vertical distance of its centre. */
export function areaGroundLimit(reach: AreaReach = 'burst') {
  if (reach === 'floor') return floorReach;
  return reach === 'burst' ? areaHeightReach : undefined;
}

/**
 * Whether an area of kind `reach` meets `body`. `ground`: the height of the ground at the area's
 * centre, on ground with heights; absent on flat ground.
 */
export function areaReaches(
  reach: AreaReach,
  body: Pick<CombatantView, 'floor' | 'jumping' | 'leap' | 'air' | 'dash' | 'tickRate'>,
  ground: number | undefined,
) {
  switch (reach) {
    case 'sky':
      return true;
    case 'rise':
      return combatantHeight(body as CombatantView) <= riseHeight;
    case 'floor':
      return (
        !isAirborne(body) && (ground === undefined || Math.abs(body.floor - ground) <= floorReach)
      );
    case 'burst':
      return (
        ground === undefined ||
        Math.abs(feetHeight(body as CombatantView) - ground) <= areaHeightReach
      );
  }
}
