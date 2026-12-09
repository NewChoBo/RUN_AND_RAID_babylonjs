import type { CombatPoint, Skill } from '../combat/combat-state.ts';
import type { HeroPower } from '../heroes/hero-power.ts';
import type { MonsterWarning } from '../monsters/monster-acts.ts';
import type { MonsterKindId } from '../monsters/monster-kinds.ts';
import type { FlowField } from '../terrain/flow-field.ts';
import type { PlacePoint } from '../terrain/placement.ts';
import type { FieldMatch } from './field-match.ts';

/**
 * A run on the practice field: a mode's rounds of monsters over slots the field reserves for
 * them. The field owns the hero, the ground and the match; the mode owns the rounds, what the
 * player earns and how the run ends, and hands them in as `FieldRunRules`.
 */

/** Something to pick up that lies on the field, such as an experience gem. */
export interface FieldGem {
  readonly id: number;
  x: number;
  z: number;
  readonly value: number;
  /** Once in reach it flies to the player and never stops. */
  drawn: boolean;
}

/** What a run did this moment, for screens to show. */
export type FieldFlourish =
  | {
      readonly id: number;
      readonly kind: 'chain';
      readonly tick: number;
      readonly from: CombatPoint;
      readonly to: CombatPoint;
    }
  | {
      readonly id: number;
      readonly kind: 'blast' | 'aura';
      readonly tick: number;
      readonly x: number;
      readonly z: number;
      readonly radius: number;
    };

export interface FieldStrike {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** The tick the ring appeared and the tick it strikes. */
  readonly warnedTick: number;
  readonly strikeTick: number;
  /** What it does, fixed when it was thrown: a later round's lightning does not change it. */
  readonly damage: number;
  readonly stunSeconds: number;
}

/** How many monsters of each kind a run can have on the field at once. */
export type FieldMonsterPool = Readonly<Partial<Record<MonsterKindId, number>>>;

/** What the field's scene draws of a run: its monsters, their warnings and what lies around. */
export interface FieldRunView {
  readonly pool: FieldMonsterPool;
  readonly bossSlot: number | undefined;
  readonly gems: readonly Readonly<FieldGem>[];
  readonly strikes: readonly FieldStrike[];
  /** What the run did in the last moments: chains, bursts, pulses. */
  readonly flourishes: readonly FieldFlourish[];
  /** The marks monsters lay on the ground before a charge, a burst, a shell or a mending. */
  readonly telegraphs: readonly MonsterWarning[];
  /** The monsters a mending just gave health to, and when. */
  readonly mended: readonly { readonly slot: number; readonly tick: number }[];
  /** The kind of the monster in `slot`, while it is on the field or falling. */
  enemyKind(slot: number): MonsterKindId | undefined;
  /** The kind `slot` is reserved for, on the field or not. */
  reserveKind(slot: number): MonsterKindId | undefined;
}

/** What the field asks of a run as it steps. */
export interface FieldRun extends FieldRunView {
  /** Set once the run has ended. The field stands still from then on. */
  readonly outcome: unknown;
  /** Set while the run waits for the player to pick. The field waits with it. */
  readonly choices: unknown;
  /** How much faster the player moves, in percent. */
  readonly moveSpeedPercent: number;
  choose(index: number): unknown;
  upgrade(skill: Skill): boolean;
  /** Where the monster of `slot` appears next, once the run has picked a place. */
  spawnPoint(slot: number): CombatPoint | undefined;
  beforeStep(): void;
  afterStep(): void;
}

/** What a run starts with: the match and the field it was built on. */
export interface FieldRunSetup {
  readonly match: FieldMatch;
  readonly playerSlot: number;
  readonly reserve: readonly { readonly slot: number; readonly kind: MonsterKindId }[];
  readonly seed: number;
  /** The player's hero's powers a run can offer. */
  readonly powers?: readonly HeroPower[];
  /** The way monsters find to the player over ground with obstacles. */
  readonly field?: FlowField;
  /** Fits a point onto ground a body can stand on, where the field has obstacles. */
  readonly place?: PlacePoint;
}

/** A mode's run for the practice field to host. */
export interface FieldRunRules<Run extends FieldRun = FieldRun> {
  /** The monsters the field reserves slots for. */
  readonly pool: FieldMonsterPool;
  start(setup: FieldRunSetup): Run;
}
