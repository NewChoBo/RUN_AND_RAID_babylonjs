import { secondsToTicks } from '../../session/tick-time.ts';
import { createPawnAirMovement } from '../../pawn/movement/air-movement.ts';
import type { CombatantView } from '../combat-state.ts';

const standardJumpSeconds = 22 / 30;
const leapSeconds = 0.5;

export const standardJumpTicks = (tickRate: number) =>
  secondsToTicks(standardJumpSeconds, tickRate);
export const leapTravelTicks = (tickRate: number) => secondsToTicks(leapSeconds, tickRate);

export const combatJumpApexMetres = 3.2;
const movementByRate = new Map<number, ReturnType<typeof createPawnAirMovement>>();

export function combatAirMovementAt(tickRate: number) {
  const cached = movementByRate.get(tickRate);
  if (cached) return cached;
  const movement = createPawnAirMovement(standardJumpTicks(tickRate), combatJumpApexMetres);
  movementByRate.set(tickRate, movement);
  return movement;
}

export function isAirborne(combatant: Pick<CombatantView, 'jumping' | 'leap' | 'air'>) {
  return !!(combatant.jumping || combatant.leap || combatant.air);
}

/** A forced launch or an active hero skill may replace the ordinary jump duration. */
export function activeJumpTicks(
  combatant: Pick<CombatantView, 'tickRate' | 'launchDuration' | 'heroView'>,
) {
  const { escapeTicks, escapeDurationTicks } = combatant.heroView;
  return (
    combatant.launchDuration ||
    (escapeTicks ? escapeDurationTicks : undefined) ||
    standardJumpTicks(combatant.tickRate)
  );
}
