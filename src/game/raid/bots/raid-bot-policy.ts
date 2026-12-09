import type { CombatPoint, CombatantView, Skill } from '../../combat/combat-state.ts';

export interface RaidBotContext {
  readonly runner: CombatantView;
  readonly partner: CombatantView;
  readonly combatants: readonly CombatantView[];
  readonly tick: number;
  readonly target?: CombatantView;
  readonly distance: number;
  readonly nearest?: CombatantView;
  readonly nearestDistance: number;
  readonly needsEvasion: boolean;
  readonly openingRange: { readonly range: number; readonly radius: number };
  canShield(ally: number): boolean;
}

type RaidBotAim =
  | { readonly kind: 'ally'; readonly slot: number }
  | { readonly kind: 'toward' }
  | { readonly kind: 'away'; readonly from: CombatPoint };

interface RaidBotSkillIntent {
  readonly eligible?: boolean;
  readonly aim?: RaidBotAim;
}

export interface RaidBotPlan {
  readonly skills?: Readonly<Partial<Record<Skill, RaidBotSkillIntent>>>;
  readonly prefer?: readonly Skill[];
}

/** Add kit-specific intent to the common targeting and cast selection. */
export type RaidBotPolicy = (context: RaidBotContext) => RaidBotPlan;
