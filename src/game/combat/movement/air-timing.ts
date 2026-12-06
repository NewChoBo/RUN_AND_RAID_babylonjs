import { secondsToTicks } from '../../session/tick-time.ts';
import type { CombatantView } from '../combat-state.ts';

const standardJumpSeconds = 22 / 30;
const leapSeconds = 0.5;

export const standardJumpTicks = (tickRate: number) =>
  secondsToTicks(standardJumpSeconds, tickRate);
export const leapTravelTicks = (tickRate: number) => secondsToTicks(leapSeconds, tickRate);

export function isAirborne(runner: Pick<CombatantView, 'jumping' | 'leap' | 'air'>) {
  return !!(runner.jumping || runner.leap || runner.air);
}

/** A forced launch or an active hero skill may replace the ordinary jump duration. */
export function activeJumpTicks(
  runner: Pick<CombatantView, 'tickRate' | 'launchDuration' | 'heroView'>,
) {
  const { escapeTicks, escapeDurationTicks } = runner.heroView;
  return (
    runner.launchDuration ||
    (escapeTicks ? escapeDurationTicks : undefined) ||
    standardJumpTicks(runner.tickRate)
  );
}
