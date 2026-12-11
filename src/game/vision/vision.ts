import type { CombatantView } from '../combat/combat-state.ts';
import type { TerrainPoint3 } from '../terrain/terrain.ts';

/** How far a side sees: the fog of war of a mode that keeps one (docs/architecture/COMBAT.md#시야). */
export interface VisionRules {
  /** Metres around each of the side's bodies that it sees. */
  readonly radius: number;
}

/** Height of the eyes, and of the mark seen on a body, above the ground it stands on. */
const eyeHeight = 1.5;
const markHeight = 1;

/**
 * The slots `team` sees now: its own bodies, and every other standing body within `radius` of
 * one of its own whose line from those eyes is not cut by `rayBlocked` (walls and cliffs).
 * Only what is here decides: the same bodies give the same answer.
 */
export function visibleSlots(
  combatants: readonly Pick<CombatantView, 'slot' | 'team' | 'x' | 'z' | 'floor' | 'respawn'>[],
  team: number,
  { radius }: VisionRules,
  rayBlocked?: (a: TerrainPoint3, b: TerrainPoint3) => boolean,
): Set<number> {
  const seers = combatants.filter((r) => r.team === team && !r.respawn);
  const seen = new Set<number>();
  for (const body of combatants) {
    if (body.team === team) {
      seen.add(body.slot);
      continue;
    }
    if (body.respawn) continue;
    const mark = { x: body.x, z: body.z, y: body.floor + markHeight };
    for (const seer of seers) {
      if (Math.hypot(body.x - seer.x, body.z - seer.z) > radius) continue;
      if (rayBlocked?.({ x: seer.x, z: seer.z, y: seer.floor + eyeHeight }, mark)) continue;
      seen.add(body.slot);
      break;
    }
  }
  return seen;
}
