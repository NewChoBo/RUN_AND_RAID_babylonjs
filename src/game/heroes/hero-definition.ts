import type { AreaReach } from '../combat/area-reach.ts';
import type { DamageType } from '../combat/damage/damage.ts';
import { shapedPowers, type HeroPower } from './hero-power.ts';
import type {
  CombatAction,
  CombatPoint,
  CombatantView,
  Combatant,
  CombatTarget,
  Skill,
  DamageTarget,
} from '../combat/combat-state.ts';
import { combatAttackEffect } from '#content/combat/attack-effects.ts';
import type { CombatStatChanges, TargetDamageBonus } from '../combat/stat-effects.ts';
import type { Infusion, CombatElement } from '../combat/element.ts';
import type { SkillAmount } from '../combat/skill-amount.ts';
import type { Affliction } from '../combat/affliction.ts';
import type { CombatSoundCue, CombatSoundId } from '#content/combat/sound-assets.ts';
import type {
  AreaAttack,
  FieldPulse,
  HitRule,
  HomingAttack,
  LockedProjectileAttack,
  ProjectileAttack,
} from '../combat/attack-rule.ts';
import type { ShotDirection } from '../combat/projectiles/projectile-contact.ts';
import type { Deployment } from '../combat/deployables.ts';
import type { TrackingDagger } from './swift/swift.ts';
import { applySkill } from '../combat/skills/skill-execution.ts';
import {
  skillKeys,
  type CombatSkillDefinition,
  type HeroSkill,
  type SkillInfo,
  type ResolvedCast,
} from '../combat/skills/skill-rule.ts';
import type { HeroId } from './hero-id.ts';
import type { PawnJumpProfile } from '../pawn/movement/jump-profile.ts';
import type { TargetedDelivery, TrackTarget } from '../combat/damage/targeted-attacks.ts';

export interface HeroStats {
  readonly hp: number;
  readonly basicAttack: number;
  /** Magic damage stat (MD). */
  readonly power: number;
  /** Base of restoration effects such as elemental infusions and run augments. */
  readonly effectPower?: number;
  readonly reach: number;
  readonly cooldown: number;
  readonly radius: number;
}
export interface AirArrow extends CombatPoint, CombatSoundCue {
  height: number;
}
export interface PlantedArea extends Readonly<CombatPoint> {
  readonly skill: Skill;
  readonly tick: number;
  readonly radius: number;
}
export interface CombatDecoy extends PlantedArea {
  readonly until: number;
  readonly facing: number;
  readonly hp: number;
}
export interface HeroView {
  readonly soundCues?: readonly CombatSoundCue[];
  readonly characterState?: { readonly kind: string };
  readonly firingStacks?: number;
  readonly trackingDagger?: TrackingDagger | null;
  readonly escapeTicks?: number;
  readonly escapeDurationTicks?: number;
  /** A held leap climbs over the first ticks and falls over the last ones, hovering between. */
  readonly escapeRiseTicks?: number;
  readonly escapeFallTicks?: number;
  readonly concealedUntil?: number;
  readonly decoy?: CombatDecoy;
  readonly phasedUntil?: number;
  readonly controlImmunityTicks?: number;
  readonly magneticFieldUntil?: number;
  readonly attackBoostUntil?: number;
  readonly airArrows?: readonly AirArrow[];
  readonly shieldMode?: boolean;
  readonly iceCrystals?: number;
  readonly iceBladesUntil?: number;
  /** Expiry per target, owned by the combatant who applied the mark. */
  readonly frostbiteUntil?: ReadonlyMap<CombatTarget, number>;
  readonly orbTicks?: number;
  readonly poisonArmed?: boolean;
  readonly poison?: { readonly target: CombatTarget } | null;
  readonly poisonedTargets?: ReadonlySet<DamageTarget>;
  readonly comboPoints?: number;
  readonly ultimateRecasts?: number;
  readonly plantedTraps?: readonly PlantedArea[];
  readonly slashes?: number;
  readonly empoweredUntil?: number;
  /** First tick on which the guard no longer blocks hits. */
  readonly guardUntil?: number;
  readonly quarry?: CombatTarget | null;
  readonly rootedTicks?: number;
  readonly rootDuration?: number;
}
export interface CombatRead {
  readonly self: CombatantView;
  tick(): number;
  /** The way this combatant's front points for attacks it does not aim (`forward` option). */
  forwardYaw(): number;
  readonly stats: HeroStats;
  /** Position or nearest collider point for the given origin. */
  position(target: DamageTarget, from?: CombatPoint): CombatantView | CombatPoint | undefined;
  ally(slot: number): CombatantView | undefined;
  /** The enemies inside an area, at the heights its kind reaches: a burst when not given. */
  enemies(center: CombatPoint, radius: number, reach?: AreaReach): CombatTarget[];
  /** The living allies inside an area, this combatant among them. */
  allies(center: CombatPoint, radius: number): number[];
  opponentCount(center: CombatPoint, radius: number): number;
  isObjective(target: CombatTarget): boolean;
  damageTargets(center: CombatPoint, radius: number, reach?: AreaReach): DamageTarget[];
  /** A custom collider may resolve contact. Undefined uses the regular point target. */
  sectorTargetContact?(
    target: DamageTarget,
    center: CombatPoint,
    halfAngle: number,
    radius: number,
    yaw?: number,
  ): boolean | undefined;
  height(combatant: CombatantView): number;
  facing(target?: CombatTarget): number;
  /** Express fixed ground in the match frame after a signed number of ticks. */
  groundPointAfter(point: CombatPoint, ticks: number): CombatPoint;
}
export interface DashOptions {
  readonly target?: CombatTarget;
  readonly comboStep?: number;
  readonly runSpeedScale?: number;
  /**
   * With `runSpeedScale`: the dash runs the way the mover steers, at that pace the whole time. It
   * keeps its heading while nothing steers it and cannot be stopped.
   */
  readonly steered?: true;
}
export interface TargetedSkillHit {
  readonly target: CombatTarget;
  readonly skill: Skill;
  readonly hit: HitRule;
  readonly delivery: TargetedDelivery;
  readonly designated?: true;
  readonly track?: TrackTarget;
}
export interface HeroCombat extends CombatRead {
  readonly self: Combatant;
  readonly tickRate: number;
  skillCooldown(skill: Skill): number;
  record(
    skill: Skill,
    point: CombatPoint,
    phase?: CombatAction['phase'],
    detail?: Pick<
      CombatAction,
      'lines' | 'lineTicks' | 'carriedBy' | 'followUp' | 'comboStep' | 'facing' | 'motionImpact'
    >,
  ): CombatAction;
  recordAreaImpact(skill: Skill, center: CombatPoint, radius: number): void;
  /** `slot` moves `percent` faster for `ticks` at 30 Hz. A new haste replaces the one running. */
  haste(slot: number, ticks: number, percent: number): void;
  strike(
    target: DamageTarget,
    hit: HitRule,
    skill: Skill,
    designated?: boolean,
    contact?: CombatPoint,
  ): void;
  /**
   * Keep hitting `target` once a second with `hit`, `pulses` times, counted to `skill`: a burn.
   * Its damage is taken from this combatant's power now. One per `key` and target.
   */
  afflict(
    target: CombatTarget,
    affliction: SkillAmount & {
      readonly key: string;
      readonly element: CombatElement;
      readonly skill: Skill;
      readonly pulses: number;
    },
  ): void;
  /**
   * This combatant's skill in `slot` as it plays now, its powers applied. A hero's own rules read
   * their numbers here rather than from their constants, so powers reach them too.
   */
  skillRule(slot: Skill): CombatSkillDefinition;
  /** The affliction this combatant keeps on `target` under `key`, to lengthen or read it. */
  affliction(target: CombatTarget, key: string): Affliction | undefined;
  placeField(skill: Skill, center: CombatPoint, radius: number, pulse: FieldPulse): void;
  damageTargetsAlong(
    origin: CombatPoint,
    direction: ShotDirection,
    length: number,
    halfWidth: number,
  ): DamageTarget[];
  isRespawnProtected(target: CombatTarget): boolean;
  dash(skill: Skill, to: CombatPoint, ticks: number, options?: DashOptions): void;
  blink(skill: Skill, to: CombatPoint, aim: CombatPoint): void;
  recordLanding(skill: Skill): void;
  finishDash(): void;
  fallFromSkill(): void;
  groundAreaActive(point: CombatPoint, radius: number): boolean;
  counter(skill: Skill): void;
  fire(skill: Skill, direction: ShotDirection, attack: ProjectileAttack): void;
  fireAt(
    skill: Skill,
    target: CombatTarget,
    point: CombatPoint,
    attack: HomingAttack | LockedProjectileAttack,
  ): void;
  deliverAt(attack: TargetedSkillHit): void;
  strikeArea(cast: ResolvedCast, attack: AreaAttack): void;
  heal(ally: number, amount: number, skill?: Skill): void;
  controlImmune(): boolean;
  barrier(ally: number, amount: number, ticks: number, skill: Skill): void;
  guardControl(ally: number, ticks: number): void;
  canTarget(id: DamageTarget): boolean;
}
export interface Hit {
  from: number | null;
  /** A hit from the ground or the mode with no attacker: a pit fall, a lightning strike. */
  readonly environmental?: true;
  /**
   * What kind of blow a hit with no attacker is, for guards that only answer one kind: the boss's
   * lightning is magic. Absent, it is a physical blow such as a monster's slam.
   */
  readonly damageType?: DamageType;
  target: CombatTarget;
  amount: number;
  skill?: Skill;
  designated?: boolean;
  contact?: CombatPoint;
  rule?: Omit<HitRule, 'powerScale'>;
  /** The element laid over the attack that made this hit, if any. */
  infusion?: Infusion;
}
/** Synchronous participant hooks. The defender can consume a hit before attacker modifiers
 * run. Damage-dealt receives the final amount on an opposing combatant, after shields. */
export interface HeroEvents {
  readonly releaseSounds?: NamedSlots<CombatSoundId> & { readonly basic: CombatSoundId };
  readonly view?: HeroView;
  readonly deployment?: Deployment;
  onCast?(combat: HeroCombat, skill: Skill): void;
  onProjectileRelease?(combat: HeroCombat, skill: Skill): void;
  onTimersAdvanced?(combat: HeroCombat): void;
  onDashEnd?(combat: HeroCombat, center: CombatPoint, target?: CombatTarget): void;
  /** Return true when contact starts a secondary action that delivers the hit. */
  onProjectileContact?(combat: HeroCombat, target: CombatTarget, skill: Skill): boolean;
  onBasicAttack?(
    combat: HeroCombat,
  ): { amount?: number; cooldown?: number; windupScale?: number } | undefined;
  /**
   * A guard may block a hostile hit of `damageType`: the attack's own type, or for a hit with no
   * attacker the type it names. A parry can convert the blocked hit to rage at its skill-specific
   * multiplier.
   */
  onIncomingHit?(
    combat: HeroCombat,
    hit: Hit,
    damageType: DamageType,
  ): boolean | { rageMultiplier: number };
  /**
   * What the hero's own rules add to its numbers right now: a passive's defense, a stance's
   * damage taken, a buff's damage dealt. Read once a tick before hits resolve.
   */
  passiveStats?(combat: HeroCombat): CombatStatChanges | undefined;
  /** More or less damage against some targets (docs/architecture/COMBAT.md#피해-계산). */
  readonly targetDamage?: readonly TargetDamageBonus[];
  /** Bonus shared with the source and living teammates. Only the strongest aura applies. */
  magicResistanceAura?(source: CombatRead, recipient: CombatantView): number;
  onOutgoingHit?(combat: HeroCombat, hit: Hit, victim?: Combatant): number;
  onDamageDealt?(combat: HeroCombat, hit: Hit, victim: Combatant, damage: number): void;
  resistsControl?(combatant: CombatantView): boolean;
  /** End an unfinished cast on stun. Return its slot so its animation ends on the same tick. */
  interruptCast?(combat: HeroCombat): Skill | undefined;
  /** Handle life-state reset in place when private cooldowns must survive a knockout. */
  onKnockout?(combat: HeroCombat): void;
  onRespawn?(combat: HeroCombat): void;
  /** All combatants have moved. Hits queued here resolve in this same simulation tick. */
  onBeforeHits?(combat: HeroCombat): void;
  onTickEnd?(combat: HeroCombat): void;
}
type Slots<T> = readonly [T, T, T, T];
type NamedSlots<T> = Readonly<{ q: T; w: T; e: T; r: T }>;
export interface HeroRuntime {
  readonly events: HeroEvents;
  cast(combat: HeroCombat, cast: ResolvedCast, rule: SkillInfo): number | void;
}
export interface HeroDefinition {
  readonly stats: HeroStats;
  readonly skills: Slots<CombatSkillDefinition>;
  /** What a mode can grant the hero during a match to change its skills. */
  readonly powers: readonly HeroPower[];
  readonly jump?: PawnJumpProfile;
  readonly basicDelivery?: { readonly kind: 'homing'; readonly speed: number };
  basicReach(combatant: CombatantView, tick: number): number;
  create(): HeroRuntime;
}
interface HeroOptions<S> {
  readonly stats: HeroStats;
  readonly create: () => S;
  readonly skills: Slots<HeroSkill<NoInfer<S>>> | NamedSlots<HeroSkill<NoInfer<S>>>;
  readonly jump?: PawnJumpProfile;
  readonly basicDelivery?: HeroDefinition['basicDelivery'];
  readonly basicReach?: HeroDefinition['basicReach'];
  /** The hero's own powers. Without them, powers are made from the shape of its skills. */
  readonly powers?: readonly HeroPower[];
  /** Powers made from the shape of the skills that mean nothing for this hero, by id. */
  readonly withoutPowers?: readonly string[];
}
// Rules are shared. Only the participant's bound callbacks can reach its private counters.
export function defineHero<S extends HeroEvents>(
  hero: HeroId,
  {
    stats,
    create,
    skills,
    jump,
    basicDelivery,
    basicReach = () => stats.reach,
    powers,
    withoutPowers,
  }: HeroOptions<S>,
): HeroDefinition {
  const slots = 'q' in skills ? ([skills.q, skills.w, skills.e, skills.r] as const) : skills;
  const defineSkill = (slot: Skill): CombatSkillDefinition => {
    const id = `${hero}:${skillKeys[slot]}` as const;
    return {
      ...slots[slot],
      id,
      effect: (context) => combatAttackEffect(hero, slot, context),
    };
  };
  const defined = [defineSkill(0), defineSkill(1), defineSkill(2), defineSkill(3)] as const;
  return {
    stats,
    skills: defined,
    powers:
      powers ?? shapedPowers(hero, defined).filter((power) => !withoutPowers?.includes(power.id)),
    basicReach,
    ...(jump && { jump }),
    ...(basicDelivery && { basicDelivery }),
    create() {
      const events = create();
      return {
        events,
        cast: (combat, cast, rule) => applySkill(rule, combat, cast, events),
      };
    },
  };
}
