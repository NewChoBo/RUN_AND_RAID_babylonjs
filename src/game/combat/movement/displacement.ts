import { combatImpactFeedback } from '#content/combat/impact-feedback.ts';
import { smoothstep } from '../../../shared/math.ts';
import type { Combatant, CombatantView, CombatPoint } from '../combat-state.ts';

/** Offset a displayed point while the body catches up to the resolved hit. */
export function displacedPosition(point: CombatPoint, r: CombatantView, subtick = 0): CombatPoint {
  const offset = r.displacement;
  if (!offset) return point;
  const remaining =
    Math.max(0, offset.remaining - subtick) / combatImpactFeedback.displacementTicks;
  const weight = smoothstep(remaining);
  return { x: point.x + offset.x * weight, z: point.z + offset.z * weight };
}

export function displaceCombatant(r: Combatant, to: CombatPoint, fromSlot: number) {
  if (r.x === to.x && r.z === to.z) return;
  const from = displacedPosition(r, r);
  r.displacement = {
    from: fromSlot,
    x: from.x - to.x,
    z: from.z - to.z,
    remaining: combatImpactFeedback.displacementTicks,
  };
  r.x = to.x;
  r.z = to.z;
}

export function advanceDisplacement(r: Combatant) {
  const offset = r.displacement;
  if (offset)
    r.displacement =
      offset.remaining > 1 ? { ...offset, remaining: offset.remaining - 1 } : undefined;
}
