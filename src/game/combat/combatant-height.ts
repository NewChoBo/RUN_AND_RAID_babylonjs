import { clamp, smoothstep } from '../../shared/math.ts';
import { PAWN_JUMP_BEHAVIOR } from '../pawn/movement/air-movement.ts';
import { AERIAL_LANDING_TICK } from '../pawn/aerial-dash.ts';
import {
  activeJumpTicks,
  combatAirMovementAt,
  combatJumpApexMetres,
  leapTravelTicks,
} from './movement/air-timing.ts';
import { createPawnJumpResolver } from '../pawn/movement/jump-profile.ts';
import { authoredCombatHz } from '../session/tick-time.ts';
import type { Combatant, CombatantView } from './combat-state.ts';

export { combatAirMovementAt, combatJumpApexMetres };
export const combatLeapApexMetres = 2.2;
export const combatLeapHeight = (fraction: number, rise = 0) => {
  if (!rise) return combatLeapApexMetres * 4 * fraction * (1 - fraction);
  // A fixed launch apex. The descending branch ends at the selected floor.
  const climb = Math.sqrt(combatLeapApexMetres);
  const drop = Math.sqrt(Math.max(0, combatLeapApexMetres - rise));
  return combatLeapApexMetres - ((1 - fraction) * climb - fraction * drop) ** 2;
};

export const resolveCombatJump = createPawnJumpResolver<Combatant, CombatantView>(
  combatAirMovementAt,
);

function airHeightAfter(r: CombatantView, ticks: number) {
  return (
    r[PAWN_JUMP_BEHAVIOR]?.heightAfter?.(r, ticks) ??
    combatAirMovementAt(r.tickRate).ballisticHeight(r.air!, ticks)
  );
}

/** Climbs with a slowing ease, hovers at the apex, then drops with a gravity-like ease. */
function heldLeapHeight(r: CombatantView, subtick: number) {
  const { escapeTicks, escapeDurationTicks = 0, escapeRiseTicks, escapeFallTicks } = r.heroView;
  if (!escapeTicks || !escapeRiseTicks || !escapeFallTicks) return undefined;
  const left = Math.max(0, r.jumping - subtick);
  const ease = (fraction: number) => 1 - (1 - clamp(fraction, 0, 1)) ** 2;
  return (
    combatJumpApexMetres *
    Math.min(ease((escapeDurationTicks - left) / escapeRiseTicks), ease(left / escapeFallTicks))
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
  if (r.launchDuration && r.launchSpeed !== undefined) {
    const elapsed = clamp(r.launchDuration - r.jumping + subtick, 0, r.launchDuration);
    return combatAirMovementAt(r.tickRate).ballisticHeight(
      {
        height: r.launchFromHeight ?? 0,
        speed: r.launchSpeed,
        elapsed: 0,
        second: false,
        thrust: false,
      },
      elapsed,
    );
  }
  return r.leap
    ? combatLeapHeight(
        Math.min(1, (r.leap.elapsed + subtick) / leapTravelTicks(r.tickRate)),
        r.leap.rise,
      )
    : (heldLeapHeight(r, subtick) ??
        combatAirMovementAt(r.tickRate).fixedHeight(
          Math.max(0, r.jumping - subtick),
          activeJumpTicks(r),
          r.launchDuration ? r.launchFromHeight : 0,
        ));
}
