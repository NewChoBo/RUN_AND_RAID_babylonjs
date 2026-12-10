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
  readonly [CombatEffectKind.Confuse]: number;
  readonly [CombatEffectKind.Taunt]: number;
  readonly [CombatEffectKind.Blind]: number;
  readonly [CombatEffectKind.Frostbite]: number;
  readonly [CombatEffectKind.Burn]: boolean;
  readonly [CombatEffectKind.Poison]: boolean;
}

export function pawnConditions(
  view: Pick<CombatView, 'tick' | 'combatants'>,
  combatant: CombatantView,
): PawnConditions {
  const { tick } = view;
  let frostbite = 0;
  let poison = false;
  let burn = false;
  for (const source of view.combatants) {
    const expires = source.heroView.frostbiteUntil?.get(combatant.slot);
    if (expires !== undefined) frostbite = Math.max(frostbite, expires - tick);
    poison ||=
      source.heroView.poison?.target === combatant.slot ||
      (source.heroView.poisonedTargets?.has(combatant.slot) ?? false);
    burn ||= source.afflictions.some(
      (held) => held.element === 'fire' && held.target === combatant.slot,
    );
  }
  return {
    stun: combatant.stunned,
    stagger: combatant.staggered,
    knockUp: combatant.launchDuration ? combatant.jumping : 0,
    slow: activeSlow(combatant),
    haste: combatant.hasteTicks,
    silence: combatant.silenced,
    confuse: combatant.confused,
    taunt: Math.max(0, (combatant.taunt?.until ?? 0) - tick),
    blind: Math.max(0, combatant.blindUntil - tick),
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
