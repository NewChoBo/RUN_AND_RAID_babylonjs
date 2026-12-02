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
interface SkillDefinition<K extends string, A extends SkillAttack> {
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
export interface InstantSkill
  extends
    SkillDefinition<'pulse', NonAttacking | AreaAttack<'cast' | 'counter' | 'spinPulse'>>,
    SteeringCast {
  readonly recastDuringDash?: never;
  readonly dashImpact?: true;
}

export interface DashRecastSkill extends RangedSkill<'pulse', AreaAttack<'dashEnd'>>, SteeringCast {
  readonly recastDuringDash: true;
  readonly travelFrame?: 'wagon';
}

export interface WardSkill extends RangedSkill<'ward', NonAttacking> {}

export interface TargetDash {
  readonly kind: 'dash';
  plan(combat: CombatRead, cast: ResolvedCast): { point: RaidPoint; ticks: number };
}

export interface TargetBlink {
  readonly kind: 'blink';
  plan(combat: CombatRead, cast: ResolvedCast): RaidPoint;
}

interface TargetSkill extends RangedSkill<
  'target',
  DirectAttack | DashStrike | HomingAttack | ProjectileAttack | NonAttacking
> {
  readonly movement?: TargetDash | TargetBlink;
}

export interface EnemyTargetSkill extends TargetSkill {
  readonly allowAlly?: never;
  readonly allyEffect?: never;
}

export interface AllyTargetSkill extends TargetSkill {
  readonly allowAlly: true | 'includingSelf';
  readonly allyEffect?: 'heal' | 'barrier';
}

export interface GroundSkill<
  A extends FieldAttack | NonAttacking = FieldAttack | NonAttacking,
> extends RangedSkill<'field', A> {
  /** Persistent installations occupy the same ground as runners. */
  readonly placement?: 'walkable';
}

export interface LeapSkill extends RangedSkill<'leap', AreaAttack<'land'>> {}

export interface ProjectileSkill extends SkillDefinition<'direction', ProjectileAttack> {
  readonly range?: never;
  readonly travelTicks?: never;
  readonly aerialVolley?: never;
  readonly aerialApexMetres?: never;
  readonly airSteering?: never;
  readonly steeringCast?: never;
}

interface DirectionalDash
  extends RangedSkill<'direction', NonAttacking | DashPathAttack>, SteeringCast {
  readonly travelTicks: number;
}

export interface GroundDashSkill extends DirectionalDash {
  readonly aerialVolley?: never;
  readonly aerialApexMetres?: never;
  readonly airSteering?: never;
}

export interface AerialVolleySkill extends DirectionalDash {
  readonly aerialVolley: true;
  readonly aerialApexMetres?: number;
  readonly airSteering?: true;
}

export type SkillInfo =
  | InstantSkill
  | DashRecastSkill
  | WardSkill
  | EnemyTargetSkill
  | AllyTargetSkill
  | GroundSkill
  | LeapSkill
  | ProjectileSkill
  | GroundDashSkill
  | AerialVolleySkill;

export function isDirectionalDash(rule: SkillInfo): rule is GroundDashSkill | AerialVolleySkill {
  return rule.kind === 'direction' && rule.travelTicks !== undefined;
}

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
export interface SkillBehavior<S, K extends SkillKind> {
  apply?(combat: HeroCombat, cast: SkillCast<K>, state: S): number | void;
}

export type HeroSkill<S, Mode extends SkillKind = SkillKind> = {
  [K in Mode]: Extract<SkillInfo, { kind: K }> & SkillBehavior<S, K>;
}[Mode];
