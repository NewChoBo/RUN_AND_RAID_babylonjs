import { activeSlow, type ActiveSlow } from './crowd-control.ts';
import type { CombatEffectKind } from './effect-kind.ts';
import type { HealthChange, CombatantView } from './combat-state.ts';
import type { CombatView } from './combat-match.ts';

/** Active conditions on a pawn. Numeric durations are remaining simulation ticks. */
export interface PawnConditions {
  readonly [CombatEffectKind.Stun]: number;
  readonly [CombatEffectKind.Stagger]: number;
  readonly [CombatEffectKind.KnockUp]: number;
  readonly [CombatEffectKind.Slow]: Readonly<ActiveSlow> | undefined;
  readonly [CombatEffectKind.Haste]: number;
  readonly [CombatEffectKind.Silence]: number;
  readonly [CombatEffectKind.Taunt]: number;
  readonly [CombatEffectKind.Blind]: number;
  readonly [CombatEffectKind.Frostbite]: number;
  readonly [CombatEffectKind.Burn]: boolean;
  readonly [CombatEffectKind.Poison]: boolean;
}

export function pawnConditions(
  view: Pick<CombatView, 'tick' | 'runners'>,
  runner: CombatantView,
): PawnConditions {
  const { tick } = view;
  let frostbite = 0;
  let poison = false;
  let burn = false;
  for (const source of view.runners) {
    const expires = source.heroView.frostbiteUntil?.get(runner.slot);
    if (expires !== undefined) frostbite = Math.max(frostbite, expires - tick);
    poison ||=
      source.heroView.poison?.target === runner.slot ||
      (source.heroView.poisonedTargets?.has(runner.slot) ?? false);
    burn ||= source.afflictions.some(
      (held) => held.element === 'fire' && held.target === runner.slot,
    );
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
    poison,
    burn,
  };
}

export type ImpactOutcome = 'damage' | 'absorbed';

export function impactOutcome(
  hit: Pick<HealthChange, 'amount' | 'absorbed'>,
): ImpactOutcome | undefined {
  if (hit.amount < 0) return 'damage';
  if (hit.absorbed) return 'absorbed';
}
