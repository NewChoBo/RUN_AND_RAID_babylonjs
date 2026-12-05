import type { DefenseModifiers } from './damage.ts';
import type { Infusion } from './element.ts';

export interface RageLoadout {
  readonly counterRank?: number;
  readonly iceShieldRank?: number;
  readonly swiftRageBonus?: boolean;
}

export interface CombatLoadout extends RageLoadout {
  readonly ranks?: readonly [number, number, number];
  /**
   * Extra damage of each skill (Q, W, E, R), in percent of its power. A mode that grows skills
   * during a match, such as the survivors run, raises it.
   */
  readonly skillPowerPercent?: readonly [number, number, number, number];
  /** Levels of the hero powers granted this match, by power id (`heroes/hero-power.ts`). */
  readonly powers?: Readonly<Record<string, number>>;
  /** Elements laid over the attacks by items or augments. Powers add their own. */
  readonly infusions?: readonly Infusion[];
}

export interface CombatModifiers extends DefenseModifiers {
  readonly hp?: number;
  readonly basicAttack?: number;
  readonly power?: number;
  readonly basicSpeedPercent?: number;
  readonly cooldownReductionPercent?: number;
  readonly moveSpeedPercent?: number;
  readonly basicDrainPercent?: number;
  readonly skillDrainPercent?: number;
  readonly ragePercent?: number;
  readonly regenPercent?: number;
}
