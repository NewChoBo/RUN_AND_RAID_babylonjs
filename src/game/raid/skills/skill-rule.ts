import type { CombatRead, HeroCombat } from '../heroes/hero-definition.ts';
import type { RaidPoint, RaidRunner, RaidTarget, Skill } from '../raid-view.ts';
import type { RaidDirection } from '../combat/projectiles/raid-projectiles.ts';
import type { RaidDamageTarget } from '../combat/raid-deployables.ts';
import type {
  AreaAttack,
  DashStrike,
  DashPathAttack,
  DirectAttack,
  FieldAttack,
  HomingAttack,
  NonAttacking,
  ProjectileAttack,
  SkillAttack,
} from './attack-rule.ts';

/** Input describes the player's gesture; attack describes what can hit after it succeeds. */
export interface SkillDefinition<K extends string, A extends SkillAttack> {
  readonly kind: K;
  readonly attack: A;
  readonly cooldownTicks?: number;
  readonly requiresJump?: true;
  readonly noRageCost?: true;
  readonly available?: (runner: RaidRunner) => boolean;
  readonly origin?: (read: CombatRead) => RaidPoint;
}
interface RangedSkill<K extends string, A extends SkillAttack> extends SkillDefinition<K, A> {
  readonly range: number;
}
interface SteeringCast {
  /** Snapshot the held movement direction on cast. Directional dashes then cast with one press. */
  readonly steeringCast?: true;
}
type TargetMovement =
  | {
      kind: 'dash';
      plan(combat: CombatRead, cast: ResolvedCast): { point: RaidPoint; ticks: number };
    }
  | { kind: 'blink'; plan(combat: CombatRead, cast: ResolvedCast): RaidPoint };

export type SkillInfo =
  | (SkillDefinition<'pulse', NonAttacking | AreaAttack<'cast' | 'counter' | 'spinPulse'>> &
      SteeringCast & {
        readonly recastDuringDash?: never;
        readonly dashImpact?: true;
      })
  | (RangedSkill<'pulse', AreaAttack<'dashEnd'>> &
      SteeringCast & {
        readonly recastDuringDash: true;
        readonly travelFrame?: 'wagon';
      })
  | RangedSkill<'ward', NonAttacking>
  | (RangedSkill<'target', DirectAttack | DashStrike | HomingAttack | NonAttacking> & {
      readonly allowAlly?: true | 'includingSelf';
      readonly allyEffect?: 'heal' | 'barrier';
      readonly movement?: TargetMovement;
    })
  | (RangedSkill<'field', FieldAttack | NonAttacking> & {
      /** Persistent installations occupy the same ground as runners. */
      readonly placement?: 'walkable';
    })
  | RangedSkill<'leap', AreaAttack<'land'>>
  | SkillDefinition<'direction', ProjectileAttack>
  | (RangedSkill<'direction', NonAttacking | DashPathAttack> &
      SteeringCast & {
        readonly travelTicks: number;
        readonly aerialVolley?: true;
        readonly aerialApexMetres?: number;
        readonly airSteering?: true;
      });

export function usesSteering(rule: SkillInfo) {
  return 'steeringCast' in rule && rule.steeringCast === true;
}

export interface ResolvedCast {
  skill: Skill;
  point: RaidPoint;
  target?: RaidTarget;
  direction?: RaidDirection;
  radius: number;
  enemies: readonly RaidDamageTarget[];
  movement?:
    { kind: 'dash'; point: RaidPoint; ticks: number } | { kind: 'blink'; point: RaidPoint };
}
export type SkillKind = SkillInfo['kind'];
export type SkillCast<K extends SkillKind> = ResolvedCast &
  (K extends 'ward'
    ? { target: number }
    : K extends 'target'
      ? { target: RaidTarget }
      : K extends 'direction'
        ? { direction: RaidDirection }
        : {});
export type HeroSkill<S, Mode extends SkillKind = SkillKind> = {
  [K in Mode]: Extract<SkillInfo, { kind: K }> & {
    apply?(combat: HeroCombat, cast: SkillCast<K>, state: S): number | void;
  };
}[Mode];
