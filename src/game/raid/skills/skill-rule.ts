import type { CombatRead, HeroCombat } from '../heroes/hero-definition.ts';
import type { RaidPoint, RaidRunner, RaidTarget, Skill } from '../raid-view.ts';
import type { RaidDirection } from '../combat/projectiles/raid-projectiles.ts';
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
  readonly steeringSince?: number;
}

export type SkillInfo =
  | (SkillDefinition<'pulse', NonAttacking | AreaAttack<'cast' | 'counter' | 'spinPulse'>> &
      SteeringCast & {
        readonly recastDuringDash?: never;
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
    })
  | RangedSkill<'field', FieldAttack | NonAttacking>
  | RangedSkill<'leap', AreaAttack<'land'>>
  | SkillDefinition<'direction', ProjectileAttack>
  | (RangedSkill<'direction', NonAttacking | DashPathAttack> &
      SteeringCast & {
        readonly travelTicks: number;
        readonly aerialVolley?: true;
      });

export function usesSteering(rule: SkillInfo, rulesVersion: number) {
  return 'steeringSince' in rule && rulesVersion >= (rule.steeringSince ?? Infinity);
}

export interface ResolvedCast {
  skill: Skill;
  point: RaidPoint;
  target?: RaidTarget;
  direction?: RaidDirection;
  radius: number;
  enemies: readonly RaidTarget[];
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
