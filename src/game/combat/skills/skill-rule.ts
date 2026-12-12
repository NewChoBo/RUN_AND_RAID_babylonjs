import type { CombatRead, DashOptions, HeroCombat } from '../../heroes/hero-definition.ts';
import type { SkillAimKind } from './skill-input.ts';
import type {
  CombatLink,
  CombatPoint,
  CombatantView,
  CombatTarget,
  Skill,
  DamageTarget,
} from '../combat-state.ts';
import type { ShotDirection } from '../projectiles/projectile-contact.ts';
import type { HeroId } from '../../heroes/hero-id.ts';
import type { AttackContext, CombatAttackEffect } from '#content/combat/attack-effects.ts';
import type {
  AreaAttack,
  DashStrike,
  DashPathAttack,
  DirectAttack,
  FieldAttack,
  HomingAttack,
  LockedProjectileAttack,
  NonAttacking,
  ProjectileAttack,
  SkillAttack,
} from '../attack-rule.ts';

/** Input describes the player's gesture; attack describes what can hit after it succeeds. */
interface SkillDefinition<K extends SkillAimKind, A extends SkillAttack> {
  readonly kind: K;
  readonly attack: A;
  readonly fx?: SkillFx;
  readonly cooldownTicks?: number;
  /**
   * The recovery after this cast that the next skill waits out. Unset, the recovery can be cut by
   * the next skill at once. Unlike a cooldown, it is not shown and holds every skill, not only this
   * one. docs/architecture/COMBAT.md#스킬-입력
   */
  readonly castRecoveryTicks?: number;
  readonly requiresJump?: true;
  /** Ordinary skills can only start on the ground. This opt-in permits a use or recast in the air. */
  readonly allowsAirCast?: true | ((combatant: CombatantView) => boolean);
  readonly noRageCost?: true;
  readonly available?: (combatant: CombatantView) => boolean;
  /** Additional caster travel, for attacks with recoil, a charge or a backstep. */
  readonly selfDash?: (read: CombatRead, cast: ResolvedCast) => SelfDash | undefined;
  readonly origin?: (read: CombatRead) => CombatPoint;
  /**
   * The links a chain cast would leap along now, shown while aiming. A chain that would strike no
   * enemy has nothing to cast at: the aim then needs a target.
   */
  readonly links?: (read: CombatRead) => readonly CombatLink[];
}
interface RangedSkill<K extends SkillAimKind, A extends SkillAttack> extends SkillDefinition<K, A> {
  readonly range: number;
}
interface SteeringCast {
  /** Snapshot the held movement direction on cast. Directional dashes then cast with one press. */
  readonly steeringCast?: true;
}
export interface InstantSkill
  extends
    SkillDefinition<'pulse', NonAttacking | AreaAttack<'cast' | 'counter' | 'spinPulse' | 'land'>>,
    SteeringCast {
  readonly recastDuringDash?: never;
}

export interface DashRecastSkill extends RangedSkill<'pulse', AreaAttack<'dashEnd'>>, SteeringCast {
  readonly recastDuringDash: true;
}

export interface WardSkill extends RangedSkill<'ward', NonAttacking> {}

export interface TargetDash {
  readonly kind: 'dash';
  plan(combat: CombatRead, cast: ResolvedCast): { point: CombatPoint; ticks: number };
}

export interface TargetBlink {
  readonly kind: 'blink';
  plan(combat: CombatRead, cast: ResolvedCast): CombatPoint;
}

interface TargetSkill extends RangedSkill<
  'target',
  DirectAttack | DashStrike | HomingAttack | LockedProjectileAttack | NonAttacking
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
  /** Persistent installations occupy the same ground as combatants. */
  readonly placement?: 'walkable';
}

export interface LeapSkill extends RangedSkill<'leap', AreaAttack<'land'>> {}

export interface ProjectileSkill extends SkillDefinition<'direction', ProjectileAttack> {
  readonly range?: never;
  readonly travelTicks?: never;
  readonly aerialVolley?: never;
  readonly aerialApexMetres?: never;
  readonly airSteering?: never;
  /** Fire along the caster's front with no aim. */
  readonly steeringCast?: 'forward';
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

interface SelfDash {
  point: CombatPoint;
  ticks: number;
  options?: DashOptions;
}
export interface ResolvedCast {
  selfDash?: SelfDash;
  leapRise?: number;
  skill: Skill;
  point: CombatPoint;
  target?: CombatTarget;
  direction?: ShotDirection;
  radius: number;
  enemies: readonly DamageTarget[];
  movement?:
    { kind: 'dash'; point: CombatPoint; ticks: number } | { kind: 'blink'; point: CombatPoint };
}
export type SkillKind = SkillInfo['kind'];
export type SkillCast<K extends SkillKind> = ResolvedCast &
  (K extends 'ward'
    ? { target: number }
    : K extends 'target'
      ? { target: CombatTarget }
      : K extends 'direction'
        ? { direction: ShotDirection }
        : unknown);
export interface SkillBehavior<S, K extends SkillKind> {
  apply?(combat: HeroCombat, cast: SkillCast<K>, state: S): number | void;
}

export type HeroSkill<S, Mode extends SkillKind = SkillKind> = {
  [K in Mode]: Extract<SkillInfo, { kind: K }> & SkillBehavior<S, K>;
}[Mode];

export const skillKeys = ['q', 'w', 'e', 'r'] as const;
export type SkillId = `${HeroId}:${(typeof skillKeys)[Skill]}`;
export type SkillFx =
  | 'arrowRain'
  | 'firePillar'
  | 'hammerSlam'
  | 'hammerLeap'
  | 'hammerThrow'
  | 'weaponSweep'
  | 'swiftLunge'
  | 'trackingDagger'
  | 'fullMoon'
  | 'dashOnly'
  | 'custom';

export type CombatSkillDefinition = SkillInfo & {
  readonly id: SkillId;
  effect(context?: AttackContext): CombatAttackEffect;
};
