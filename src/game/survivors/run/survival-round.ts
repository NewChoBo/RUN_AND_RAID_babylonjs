import type { MonsterKindId } from '../../monsters/monster-kinds.ts';
import type { WaveRule } from '../../waves/wave-director.ts';
import type { Augment } from './augment.ts';

/**
 * Lightning that the arena throws at the ground around the player: rings warn where it will
 * land, then it strikes everything inside them, monsters included.
 */
export interface SurvivalLightning {
  readonly everySeconds: number;
  /** Rings in each volley. The first is laid where the player stands. */
  readonly count: number;
  readonly radius: number;
  readonly damage: number;
  readonly stunSeconds: number;
  /** How long a ring warns before it strikes. */
  readonly telegraphSeconds: number;
  /** How far from the player the other rings fall, in metres. */
  readonly spread: number;
}

/**
 * One round of a run. A horde round fills the field with monsters, a hazard round adds the
 * arena's lightning, a boss round ends when its boss falls. Rounds mix these as they like.
 */
export interface SurvivalRound {
  readonly kind: 'horde' | 'hazard' | 'boss';
  /** How long the fight lasts. A boss round ends when the boss falls instead. */
  readonly seconds: number;
  readonly wave?: WaveRule<MonsterKindId>;
  readonly lightning?: SurvivalLightning;
  readonly boss?: MonsterKindId;
  /** Champions that come once, as the fight opens: small bosses among the wave. */
  readonly elites?: readonly MonsterKindId[];
  /** Monsters brought in this round hit harder by this much, in percent. */
  readonly enemyDamagePercent?: number;
  /** Monsters brought in this round take this much less damage, in percent. */
  readonly enemyToughnessPercent?: number;
}

/** What the run reserves: how many monsters of each kind can stand on the field at once. */
export type SurvivalPool = Readonly<Partial<Record<MonsterKindId, number>>>;

export interface SurvivalStage {
  readonly rounds: readonly SurvivalRound[];
  readonly pool: SurvivalPool;
  /** Seconds of the banner before each round and of the rest after it. */
  readonly introSeconds: number;
  readonly breakSeconds: number;
  /** Scales the experience each level needs. */
  readonly experienceScale: number;
  /** What a level-up offers, and how many at once. */
  readonly augments: readonly Augment[];
  readonly choiceCount: number;
  /** Every this many levels a level-up offers the hero's powers instead of augments. */
  readonly powerEvery: number;
}
