import type { CombatAttackVisual } from '#content/combat/attack-effects.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { CombatSoundCue } from '#content/combat/sound-assets.ts';
import type { DamageType } from './damage/damage.ts';
import type { CombatLoadout, CombatModifiers } from './combat-loadout.ts';
import type { Affliction } from './affliction.ts';
import type { HeroStats, HeroView } from '../heroes/hero-definition.ts';
import type { HeroId } from '../heroes/hero-id.ts';
import type { PawnPosition, PawnState } from '../pawn/pawn.ts';
import type {
  PAWN_JUMP_BEHAVIOR,
  PawnAirState,
  PawnJumpBehavior,
} from '../pawn/movement/air-movement.ts';
import type { ProjectileProfile, SkillAttack } from './attack-rule.ts';
import type { CombatSkillDefinition, SkillKind, SkillId } from './skills/skill-rule.ts';
import type { SkillAimKind } from './skills/skill-input.ts';
import type { SkillCooldowns } from './skills/skill-cooldowns.ts';
import type { CombatTargetId } from './combat-target.ts';
import type { ProjectileTrace } from './projectiles/projectiles.ts';

/**
 * The held movement input, in the form match records store. `brake` is how hard the combatant
 * holds back; a ground that has no use for it ignores it.
 */
interface CombatMovementInput {
  side: number;
  brake: number;
  yaw: number;
  steeringStrength: number;
}

export type DamageTarget = CombatTargetId;
export type CombatJumpBehavior = PawnJumpBehavior<Combatant, CombatantView>;

export interface CombatDash {
  skill: Skill;
  /** Aim at release can differ from travel, for instance for recoil or a wall-clipped dash. */
  facing?: number;
  // Endpoints at cast time.
  from: CombatPoint;
  to: CombatPoint;
  elapsed: number;
  ticks: number;
  target?: CombatTarget;
  readonly aerialVolley?: boolean;
  readonly aerialFlightOnly?: true;
  readonly aerialApexMetres?: number;
  /** The flight keeps its endpoints on the ground where it began, while the host's frame moves. */
  readonly aerialGroundAnchored?: true;
  readonly airSteering?: true;
  /** A charge the mover steers: it runs along `facing` at this many times its running pace. */
  readonly steeredRun?: number;
  readonly takeoffHeight?: number;
  readonly sustainRun?: true;
  readonly struck?: { target: CombatTarget; tick: number }[];
  /** The cast cue receives its impact position only if this dash reaches its finish. */
  readonly landingCueId?: number;
}
export type CombatPoint = PawnPosition;
export type CombatTarget = CombatTargetId;
export interface HealingFlight extends Readonly<CombatPoint> {
  readonly started: number;
  readonly arrives: number;
  readonly elevation: number;
  readonly victim: number;
  readonly killer: number;
  readonly target: number;
}
/** Effective HP delta and barrier absorption at contact. A null source is the boss. */
export interface HealthChange extends Readonly<CombatPoint> {
  readonly visual: CombatAttackVisual;
  readonly skill?: Skill | 'basic';
  /** Which defense applies to the contact. Wagon and boss hits bypass combatant defenses. */
  readonly damageType?: DamageType;
  readonly beforeDefense?: number;
  readonly afterDefense?: number;
  readonly absorbed?: number;
  /** Presentation weight of damage that reached HP after defense and absorption. */
  readonly impact?: 'light' | 'heavy' | 'repeated';
  /** Damage over time an earlier hit left, such as a burn's: not a fresh attack. */
  readonly lingering?: true;
  /** A critical hit: the attack landed for double. */
  readonly critical?: true;
  readonly tick: number;
  /** KO recovery is applied with the kill, but the number and crosses arrive with the energy. */
  readonly displayTick?: number;
  readonly from: number | null;
  readonly target: CombatTarget;
  readonly amount: number;
  readonly elevation: number;
}
export type Skill = 0 | 1 | 2 | 3;
export interface LeapPath {
  readonly floor: number;
  readonly rise: number;
  /** Fraction of the arc clear before terrain contact. */
  readonly clear: number;
  readonly canLand: boolean;
}
/** A stroke between two bodies, such as one leap of a chain. */
export interface CombatLink {
  readonly from: CombatPoint;
  readonly to: CombatPoint;
  /** The link ends on an enemy it strikes, not on an ally it only passes through. */
  readonly strikes?: true;
}
export interface CombatAim {
  kind: SkillKind;
  /** The skill being aimed, so a guide can show what it sets down. */
  skill?: Skill;
  flight?: Pick<ProjectileProfile, 'angles' | 'guide' | 'contact'>;
  /** End of the dash in the host's coordinate frame at arrival. */
  dash?: { ticks: number; aerialVolley?: boolean; end: CombatPoint | null };
  /** Predicted feet positions while the current steering input is held. */
  aerialPath?: readonly Vec3[];
  leapPath?: LeapPath;
  /** Reach of each fired lane up to its first terrain contact, in profile order. */
  flightDistances?: readonly number[];
  flightYaw?: number;
  launchFloor?: number;
  areaHeightLimit?: number;
  areaFloor?: number;
  areaSector?: { yaw: number; halfAngle: number };
  selfDashEnd?: CombatPoint;
  blinkEnd?: CombatPoint;
  /** The links a chain would leap along if cast now, from bodies where they stand. */
  links?: readonly CombatLink[];
  /** Combatant's bounded landing position in the host's coordinate frame at cast time. */
  landing?: CombatPoint;
  /** Leap impact in the host's coordinate frame on arrival. */
  landingImpact?: CombatPoint;
  status: 'needDirection' | 'ready' | 'needTarget' | 'outOfRange' | 'invalidGround' | 'unavailable';
  origin: Readonly<CombatPoint>;
  point: Readonly<CombatPoint> | null;
  range: number;
  radius: number;
  distance: number | null;
  target?: CombatTarget;
  count?: number;
  allies?: number;
}
// A match assigns a stable side ID to each combatant; allies share the same ID.
export type Team = number;
/** A secondary circle is anchored where the attack actually resolved. */
export interface CombatAreaImpact extends Readonly<CombatPoint> {
  readonly tick: number;
  readonly slot: number;
  readonly skill: Skill;
  readonly radius: number;
}
export interface CombatAction {
  readonly visual: CombatAttackVisual;
  readonly skillId?: SkillId;
  readonly fx?: CombatSkillDefinition['fx'];
  readonly aimKind?: SkillAimKind;
  readonly attackKind?: SkillAttack['kind'];
  readonly fieldPulse?: number;
  /** Ticks from the cast (or the field's impact) to its first pulse. */
  readonly fieldFirstPulse?: number;
  readonly sound: CombatSoundCue;
  readonly facing?: number;
  readonly fieldTicks?: number;
  readonly fieldImpactTick?: number;
  readonly fieldHitRadius?: number;
  readonly basicSpeed?: number;
  /** Clip time sampled at the scheduled strike or projectile release. */
  readonly basicContactSeconds?: number;
  readonly projectile?: true;
  readonly cancelledAt?: number;
  readonly releaseTick?: number;
  readonly recoveryUntil?: number;
  /** Accepted target for the cast or basic attack. It stays bound to this action. */
  readonly trackedTarget?: CombatTarget;
  readonly flightTrace?: Readonly<ProjectileTrace>;
  /** Caster's position when a delayed area hit lands. */
  readonly impactOrigin?: Readonly<CombatPoint>;
  /** A motion impact is sampled once from the caster when it actually activates. */
  readonly motionImpact?:
    'pending' | { tick: number; point: Readonly<CombatPoint>; height: number };
  readonly comboStep?: number;
  readonly lines?: readonly { from: CombatPoint; to: CombatPoint }[];
  /** How many ticks after the action its lines still act, for readers that draw them. */
  readonly lineTicks?: number;
  /**
   * The combatant whose body carries the lines while they gather: readers move them with it until
   * they set off. Where they set off from is a follow-up action's.
   */
  readonly carriedBy?: number;
  /** A later part of an earlier cast, such as the next hop of a chain: seen and heard, not posed. */
  readonly followUp?: true;
  readonly id: number;
  readonly tick: number;
  readonly slot: number;
  readonly hero: HeroId;
  readonly skill: Skill | 'basic';
  readonly phase?: 'ground' | 'dash' | 'spin';
  readonly from: Readonly<CombatPoint>;
  readonly to: Readonly<CombatPoint>;
  // Capture the footprint at emission so later buffs or movement cannot resize an old impact.
  readonly footprint?: { readonly radius: number; readonly halfAngle?: number };
  readonly fromY: number;
  readonly toY: number;
}

export interface CombatPawn extends PawnState {
  slot: number;
  team: Team;
}

export interface Combatant extends CombatPawn, CombatMovementInput, PawnAirState, SkillCooldowns {
  readonly tickRate: number;
  readonly [PAWN_JUMP_BEHAVIOR]?: CombatJumpBehavior;
  trainingDummy?: true;
  /** Regenerating at the faster rate of a combatant that has gone a while without damage. */
  resting?: boolean;
  jetFuel?: number;
  readonly spinTicks: number;
  spin: {
    skill: Skill;
    remaining: number;
    duration: number;
    interval: number;
    radius: number;
    locksJump?: true;
    cancelCue?: CombatAction & { cancelledAt?: number };
  } | null;
  dash: CombatDash | null;
  readonly heroView: HeroView;
  hero: HeroId;
  /** Visual offset from the resolved combat position during a push or pull. */
  displacement?: {
    /** Source slot for effects attached to the moving body. */
    readonly from: number;
    readonly x: number;
    readonly z: number;
    readonly remaining: number;
  };
  rage: number;
  /** Historical wire field name retained for saved matches. */
  readonly rageLoadout: CombatLoadout;
  /** Damage over time this combatant keeps on others, such as burns. */
  afflictions: Affliction[];
  readonly modifiers: CombatModifiers;
  readonly stats: HeroStats;
  lastStrike: CombatTarget | null;
  lastWard: number | null;
  appliedBrake: number;
  // Endpoints in the host's coordinate frame at takeoff.
  leap: Readonly<{
    skill: Skill;
    from: Readonly<CombatPoint>;
    to: Readonly<CombatPoint>;
    rise?: number;
    elapsed: number;
  }> | null;
  basic: number;
  readonly slowed: number;
  /** Height at impact, sampled before a knock-up replaces the current airborne motion. */
  launchFromHeight?: number;
  /**
   * Upward speed of the current knock-up, in metres per tick. The body then falls under the
   * jump's gravity from `launchFromHeight`. A jump's fixed arc when absent.
   */
  launchSpeed?: number;
  kills: number;
  /** Damage dealt to the mode's objective, tallied by the mode's `objective.strike`. */
  objectiveDamage: number;
  deaths: number;
  assists: number;
}
/** Whether no skill, attack or hazard may take `target` as its target this tick. */
export function untargetable(
  target: (CombatPoint & { readonly untargetableUntil?: number }) | undefined,
  tick: number,
) {
  return tick < (target?.untargetableUntil ?? 0);
}
/** Aiming at a protected combatant is allowed. Status and damage are checked on contact. */
export function respawnProtected(
  target: (CombatPoint & { readonly respawnInvulnerableUntil?: number }) | undefined,
  tick: number,
) {
  return tick < (target?.respawnInvulnerableUntil ?? 0);
}
export type CombatantView = Readonly<Omit<Combatant, 'cooldowns'>> & {
  readonly cooldowns: readonly number[];
};

export interface CombatTraining {
  dummySlot: number;
  lastDamage: number;
  totalDamage: number;
}
