import type { RaidPoint, RaidRunner, Skill } from '../raid-view.ts';

export interface RaidBotContext {
  readonly runner: RaidRunner;
  readonly partner: RaidRunner;
  readonly combatants: readonly RaidRunner[];
  readonly tick: number;
  readonly target?: RaidRunner;
  readonly distance: number;
  readonly nearest?: RaidRunner;
  readonly nearestDistance: number;
  readonly needsEvasion: boolean;
  readonly openingRange: { readonly range: number; readonly radius: number };
  canShield(ally: number): boolean;
}

type RaidBotAim =
  | { readonly kind: 'ally'; readonly slot: number }
  | { readonly kind: 'toward' }
  | { readonly kind: 'away'; readonly from: RaidPoint };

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
