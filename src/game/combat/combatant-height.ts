import { clamp, smoothstep } from '../../shared/math.ts';
import { createPawnAirMovement, PAWN_JUMP_BEHAVIOR } from '../pawn/movement/air-movement.ts';
import { AERIAL_LANDING_TICK } from '../pawn/aerial-dash.ts';
import { activeJumpTicks, leapTravelTicks, standardJumpTicks } from './movement/air-timing.ts';
import { createPawnJumpResolver } from '../pawn/movement/jump-profile.ts';
import { authoredCombatHz } from '../session/tick-time.ts';
import type { Combatant, CombatantView } from './combat-state.ts';

export const combatJumpApexMetres = 3.2;
export const combatLeapApexMetres = 2.2;
export const combatLeapHeight = (fraction: number, rise = 0) => {
  if (!rise) return combatLeapApexMetres * 4 * fraction * (1 - fraction);
  // A fixed launch apex. The descending branch ends at the selected floor.
  const climb = Math.sqrt(combatLeapApexMetres);
  const drop = Math.sqrt(Math.max(0, combatLeapApexMetres - rise));
  return combatLeapApexMetres - ((1 - fraction) * climb - fraction * drop) ** 2;
};

const movementByRate = new Map<number, ReturnType<typeof createPawnAirMovement>>();
export function combatAirMovementAt(tickRate: number) {
  const cached = movementByRate.get(tickRate);
  if (cached) return cached;
  const movement = createPawnAirMovement(standardJumpTicks(tickRate), combatJumpApexMetres);
  movementByRate.set(tickRate, movement);
  return movement;
}

export const resolveCombatJump = createPawnJumpResolver<Combatant, CombatantView>(
  combatAirMovementAt,
);

function airHeightAfter(r: CombatantView, ticks: number) {
  return (
    r[PAWN_JUMP_BEHAVIOR]?.heightAfter?.(r, ticks) ??
    combatAirMovementAt(r.tickRate).ballisticHeight(r.air!, ticks)
  );
}

export function combatantHeight(r: CombatantView, subtick = 0) {
  if (r.dash?.aerialVolley) {
    // The Max take flips around the pelvis. The moving character supplies the lift above the arena.
    const age = (r.dash.elapsed + subtick) * (authoredCombatHz / r.tickRate);
    const apex = r.dash.aerialApexMetres ?? combatJumpApexMetres;
    const takeoff = r.dash.takeoffHeight ?? 0;
    if (r.dash.aerialFlightOnly) {
      const progress = Math.min(1, (r.dash.elapsed + subtick) / r.dash.ticks);
      const peak = Math.max(apex, takeoff);
      if (progress <= 0.5) return takeoff + (peak - takeoff) * smoothstep(progress * 2);
      return peak * smoothstep((1 - progress) * 2);
    }
    const peak = Math.max(apex, takeoff);
    if (age <= 18) return takeoff + (peak - takeoff) * smoothstep(clamp((age - 3) / 15, 0, 1));
    return peak * smoothstep(clamp((AERIAL_LANDING_TICK - age) / 18, 0, 1));
  }
  if (r.air && !r.launchDuration) return airHeightAfter(r, subtick);
  return r.leap
    ? combatLeapHeight(
        Math.min(1, (r.leap.elapsed + subtick) / leapTravelTicks(r.tickRate)),
        r.leap.rise,
      )
    : combatAirMovementAt(r.tickRate).fixedHeight(
        Math.max(0, r.jumping - subtick),
        activeJumpTicks(r),
        r.launchDuration ? r.launchFromHeight : 0,
      );
}
