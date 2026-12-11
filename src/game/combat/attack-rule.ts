import type { SkillAmount } from './skill-amount.ts';
import type { StatEffect } from './stat-effects.ts';
import type { PawnPosition } from '../pawn/pawn.ts';
import type { CrowdControlEffect } from './crowd-control.ts';
import type { CombatEffectKind } from './effect-kind.ts';
import type { AttackArea, CircleArea } from './attack-area.ts';
import { secondsToTicks } from '../session/tick-time.ts';

export type ForcedMotion =
  | {
      readonly kind: typeof CombatEffectKind.KnockUp;
      /**
       * How high above where it was hit the target is thrown, in metres. As high as a jump when
       * absent. It falls under the jump's gravity, so the height sets how long it is up.
       */
      readonly apexMetres?: number;
    }
  | {
      readonly kind: typeof CombatEffectKind.Push;
      readonly origin?: PawnPosition;
      readonly distance?: number;
    }
  | {
      readonly kind: typeof CombatEffectKind.Pull;
      readonly origin?: PawnPosition;
      readonly stopDistance?: number;
      readonly maxDistance?: number;
    };

/** Resolve base damage against the attacker's power at impact, then apply the defender's rules. */
export interface HitRule extends SkillAmount {
  /** This skill contact follows basic-hit rules while retaining its skill damage and cue. */
  readonly inheritsBasicHit?: true;
  readonly objectiveDamageScale?: number;
  readonly effectStage?: 'periodic';
  /** Ongoing pulses or automatic rounds use a quieter contact cue. */
  readonly recurring?: true;
  readonly control?: readonly CrowdControlEffect[];
  /** Buffs and debuffs the hit leaves on its target, such as a defense break. */
  readonly statEffects?: readonly StatEffect[];
  readonly forcedMotion?: ForcedMotion;
  readonly piercesShield?: true;
  /**
   * A hit an earlier one left behind, such as a burn's: no infusion rides on it, and a basic
   * attack's guard does not stop it.
   */
  readonly lingering?: true;
}

// Ellipse axes are in metres, in the frame of the moving projectile. A height limit is inclusive.
export interface ProjectileContact {
  readonly halfWidth: number;
  readonly halfDepth: number;
  readonly maxHeight?: number;
}
export interface ProjectileProfile {
  readonly reach: number;
  readonly speed: number;
  readonly angles: readonly number[];
  /** Dense volleys display the envelope between the outermost flight angles. */
  readonly guide?: 'sector';
  readonly hitPerArrow?: boolean;
  readonly repeatHitScale?: number;
  readonly pierceScale?: number;
  readonly pierces: boolean;
  readonly contact: ProjectileContact;
}
interface AttackWindup {
  /** Ticks retained for content authored against the original match clock. */
  readonly windupTicks?: number;
  readonly windupSeconds?: number;
}

export function attackWindupTicks(attack: AttackWindup, tickRate: number): number | undefined {
  if (attack.windupSeconds !== undefined) return secondsToTicks(attack.windupSeconds, tickRate);
  return attack.windupTicks;
}

export interface ProjectileAttack extends AttackWindup {
  readonly kind: 'projectile';
  readonly splashRadius?: number;
  readonly dashContact?: DashPathAttack;
  readonly flight: ProjectileProfile;
  readonly hit: HitRule;
}

/**
 * Aim at the selected body until release, then sweep a straight path. The shot stops at that body
 * and meets no other, unless `pierceScale` is set: then it runs its whole reach through every
 * enemy body on the line, each one taking `pierceScale` times what the one before it took.
 */
export interface LockedProjectileAttack extends AttackWindup {
  readonly kind: 'lockedProjectile';
  readonly flight: Pick<ProjectileProfile, 'reach' | 'speed' | 'contact' | 'pierceScale'>;
  readonly hit: HitRule;
  readonly basicRecoveryAfterReleaseSeconds?: number;
  readonly trailSeconds?: number;
}

export type ProjectileDelivery = ProjectileAttack | LockedProjectileAttack;

export function isProjectileAttack(attack: SkillAttack): attack is ProjectileDelivery {
  return attack.kind === 'projectile' || attack.kind === 'lockedProjectile';
}

export type FieldEffect =
  | {
      readonly kind: 'damageEnemies';
      readonly hit: HitRule;
      /** Metres from the field centre. Defaults to the placement footprint. */
      readonly radius?: number;
      readonly pullToCenter?: true;
    }
  | { readonly kind: 'controlEnemies'; readonly control: readonly CrowdControlEffect[] }
  | { readonly kind: 'healAllies'; readonly powerScale: number };
export interface FieldPulse {
  readonly intervalTicks: number;
  /** Ticks from placement to the first pulse, when it comes sooner than one interval. */
  readonly firstTicks?: number;
  readonly count: number;
  readonly effect: FieldEffect;
  readonly attraction?: {
    readonly intervalSeconds: number;
    readonly speedMetresPerSecond: number;
    readonly stopDistance: number;
  };
}

export interface AreaHit {
  readonly area: AttackArea;
  readonly hit: HitRule;
}
export interface DirectAttack {
  readonly kind: 'direct';
  readonly on: 'cast';
  readonly hit: HitRule;
  readonly splash?: AreaHit;
}
export interface DashStrike {
  readonly kind: 'direct';
  readonly on: 'dashEnd';
  readonly contactRange: number;
  readonly hit: HitRule;
}
export interface DashPathAttack {
  readonly kind: 'dashPath';
  readonly halfWidth: number;
  readonly maxHeightDifference?: number;
  readonly repeatSeconds?: number;
  readonly hit: HitRule;
}
export type AreaTrigger = 'cast' | 'land' | 'spinPulse' | 'counter' | 'dashEnd';
/**
 * With a windup, an area cast gathers first and strikes when the windup ends, around wherever its
 * caster stands by then. A caster who is knocked out or loses control before that strikes nothing.
 */
export interface AreaAttack<T extends AreaTrigger = AreaTrigger> extends AreaHit, AttackWindup {
  readonly kind: 'area';
  readonly on: T;
}
/** A designated target is locked at cast time. Other bodies cannot intercept this shot. */
export interface HomingAttack extends AttackWindup {
  readonly kind: 'homing';
  readonly speed: number;
  readonly hit: HitRule;
  readonly splash?: AreaHit;
}
export interface FieldAttack {
  readonly kind: 'field';
  readonly area: CircleArea;
  /** The skill applies its effects to the recipients present at cast time. */
  readonly locksRecipients?: true;
  readonly hit?: HitRule;
  readonly hitDelayTicks?: number;
  readonly pulse?: FieldPulse;
}
export interface NonAttacking {
  readonly kind: 'none';
  readonly area?: CircleArea;
  readonly dashContact?: DashPathAttack;
  /** A custom effect can apply around a later contact or an existing installation. */
  readonly areaCenter?: 'volleyImpact' | 'deployment';
}
export type SkillAttack =
  | NonAttacking
  | DirectAttack
  | DashStrike
  | DashPathAttack
  | AreaAttack
  | ProjectileDelivery
  | HomingAttack
  | FieldAttack;
export const noAttack: NonAttacking = { kind: 'none' };

export function dashContactAttack(attack: SkillAttack) {
  if (attack.kind === 'dashPath') return attack;
  if ('dashContact' in attack) return attack.dashContact;
}

export function attackArea(attack: SkillAttack) {
  switch (attack.kind) {
    case 'area':
    case 'field':
    case 'none':
      return attack.area;
    case 'homing':
      return attack.splash?.area;
    case 'direct':
      return attack.on === 'cast' ? attack.splash?.area : undefined;
    default:
      return undefined;
  }
}
