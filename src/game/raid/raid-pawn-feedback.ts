import { activeSlow, type ActiveSlow } from './raid-control.ts';
import { RaidEffectKind } from './raid-effect-kind.ts';
import type { RaidHealthChange, RaidRunner, RaidView } from './raid-view.ts';

/** Active conditions on a pawn. Numeric durations are remaining simulation ticks. */
export interface RaidPawnConditions {
  readonly [RaidEffectKind.Stun]: number;
  readonly [RaidEffectKind.Stagger]: number;
  readonly [RaidEffectKind.KnockUp]: number;
  readonly [RaidEffectKind.Slow]: Readonly<ActiveSlow> | undefined;
  readonly [RaidEffectKind.Haste]: number;
  readonly [RaidEffectKind.Silence]: number;
  readonly [RaidEffectKind.Taunt]: number;
  readonly [RaidEffectKind.Blind]: number;
  readonly [RaidEffectKind.Frostbite]: number;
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
