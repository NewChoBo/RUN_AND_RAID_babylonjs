import { activeSlow, type ActiveSlow } from './raid-control.ts';
import type { RaidHealthChange, RaidRunner, RaidView } from './raid-view.ts';

/** Active conditions on a pawn. Numeric durations are remaining simulation ticks. */
export interface RaidPawnConditions {
  readonly stun: number;
  readonly stagger: number;
  readonly knockUp: number;
  readonly slow: Readonly<ActiveSlow> | undefined;
  readonly haste: number;
  readonly silence: number;
  readonly taunt: number;
  readonly blind: number;
  readonly frostbite: number;
}

export function raidPawnConditions(
  view: Pick<RaidView, 'tick' | 'runners'>,
  runner: RaidRunner,
): RaidPawnConditions {
  const { tick } = view;
  let frostbite = 0;
  for (const source of view.runners) {
    const expires = source.heroView.frostbiteUntil?.get(runner.slot);
    if (expires !== undefined) frostbite = Math.max(frostbite, expires - tick);
  }
  return {
    stun: runner.stunned,
    stagger: runner.staggered,
    knockUp: runner.launchDuration ? runner.jumping : 0,
    slow: activeSlow(runner),
    haste: runner.hasteTicks,
    silence: runner.silenced,
    taunt: Math.max(0, (runner.taunt?.until ?? 0) - tick),
    blind: Math.max(0, runner.blindUntil - tick),
    frostbite,
  };
}

export type RaidImpactOutcome = 'damage' | 'absorbed';

export function raidImpactOutcome(
  hit: Pick<RaidHealthChange, 'amount' | 'absorbed'>,
): RaidImpactOutcome | undefined {
  if (hit.amount < 0) return 'damage';
  if (hit.absorbed) return 'absorbed';
}
