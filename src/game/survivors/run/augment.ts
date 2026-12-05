import type { CombatModifiers } from '../../combat/combat-loadout.ts';
import type { CombatStatChanges } from '../../combat/stat-effects.ts';
import type { ChoiceOption } from '../../progression/choices.ts';

/**
 * What one level of an augment does. Levels add up: two levels of `stats` give twice the stats.
 * Effects the combat already knows change the hero's numbers; the rest are the run's own.
 */
export type AugmentEffect =
  /** The hero's numbers in combat: damage, toughness, attack speed, penetration. */
  | { readonly kind: 'stats'; readonly stats: CombatStatChanges }
  /** The hero's fixed modifiers that combat reads as it goes: drain, cooldown reduction. */
  | { readonly kind: 'modifiers'; readonly modifiers: CombatModifiers }
  /** The run's own numbers. */
  | {
      readonly kind: 'run';
      readonly field:
        | 'moveSpeedPercent'
        | 'pickupPercent'
        | 'experiencePercent'
        | 'rageOnKill'
        | 'regenPercentPerSecond';
      readonly amount: number;
    }
  /** Basic hits jump as lightning to more monsters nearby, for a share of the hit. */
  | {
      readonly kind: 'chain';
      readonly targets: number;
      readonly share: number;
      readonly reach: number;
    }
  /** A fallen monster bursts and hurts the monsters around it, by the hero's power. */
  | { readonly kind: 'deathBlast'; readonly radius: number; readonly powerScale: number }
  /** Every few seconds a pulse hurts the monsters around the hero, by the hero's power. */
  | {
      readonly kind: 'aura';
      readonly radius: number;
      readonly everySeconds: number;
      readonly powerScale: number;
    }
  /** The arena's lightning passes the hero by. */
  | { readonly kind: 'lightningWard' };

export interface Augment<Id extends string = string> extends ChoiceOption<Id> {
  /** `stat` augments shape numbers; `special` ones change how the run plays. */
  readonly tier: 'stat' | 'special';
  readonly effect: AugmentEffect;
}
