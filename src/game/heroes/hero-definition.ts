import type {
  RaidAction,
  RaidPoint,
  RaidRunner,
  Runner,
  RaidTarget,
  Skill,
} from '../raid/raid-view.ts';
import type { RaidAttackEffect } from '#content/raid/balance/attack-effects.ts';
import type { RaidDefenseModifiers } from '#content/raid/balance/defenses.ts';
import type { RaidSoundCue, RaidSoundId } from '#content/raid/battle/sound-assets.ts';
import type {
  AreaAttack,
  FieldPulse,
  HitRule,
  HomingAttack,
  ProjectileAttack,
} from '../combat/attack-rule.ts';
import type { ShotDirection } from '../combat/projectile-contact.ts';
import type { RaidDamageTarget } from '../raid/combat/raid-deployables.ts';
import type { Deployment } from '../combat/deployables.ts';
import type { TrackingDagger } from './swift/swift.ts';
import { applySkill } from '../combat/skill-execution.ts';
import type { HeroSkill, SkillInfo, ResolvedCast } from '../combat/skill-rule.ts';
import type { PawnJumpProfile } from '../pawn/movement/jump-profile.ts';

export interface HeroStats {
  readonly hp: number;
  readonly basicAttack: number;
  /** Base for skill coefficients, healing and barriers. */
  readonly power: number;
  readonly reach: number;
  readonly cooldown: number;
  readonly radius: number;
}
export interface AirArrow extends RaidPoint, RaidSoundCue {
  height: number;
}
export interface HeroView {
  readonly soundCues?: readonly RaidSoundCue[];
  readonly characterState?: { readonly kind: string };
  readonly firingStacks?: number;
  readonly trackingDagger?: TrackingDagger | null;
  readonly escapeTicks?: number;
  readonly concealedUntil?: number;
  readonly phasedUntil?: number;
  readonly controlImmunityTicks?: number;
  readonly magneticFieldUntil?: number;
  readonly attackBoostUntil?: number;
  readonly airArrows?: readonly AirArrow[];
  readonly burns?: readonly { readonly target: RaidTarget; readonly next: number }[];
  readonly shieldMode?: boolean;
  readonly iceCrystals?: number;
  readonly iceBladesUntil?: number;
  /** Expiry per target, owned by the runner who applied the mark. */
  readonly frostbiteUntil?: ReadonlyMap<RaidTarget, number>;
  readonly orbTicks?: number;
  readonly poisonArmed?: boolean;
  readonly poison?: { readonly target: RaidTarget } | null;
  readonly comboPoints?: number;
  readonly ultimateRecasts?: number;
  readonly slashes?: number;
  readonly empoweredUntil?: number;
  /** First tick on which the guard no longer blocks hits. */
  readonly guardUntil?: number;
  readonly quarry?: RaidTarget | null;
  readonly rootedTicks?: number;
  readonly rootDuration?: number;
}
export interface CombatRead {
  readonly self: RaidRunner;
  tick(): number;
  readonly stats: HeroStats;
  /** Enemy runner, deployable, or the closest point of the wagon body to the given origin. */
  position(target: RaidDamageTarget, from?: RaidPoint): RaidRunner | RaidPoint | undefined;
  ally(slot: number): RaidRunner | undefined;
  enemies(center: RaidPoint, radius: number): RaidTarget[];
  opponentCount(center: RaidPoint, radius: number): number;
  isObjective(target: RaidTarget): boolean;
  damageTargets(center: RaidPoint, radius: number): RaidDamageTarget[];
  /** A custom collider may resolve contact. Undefined uses the regular point target. */
  sectorTargetContact?(
    target: RaidDamageTarget,
    center: RaidPoint,
    halfAngle: number,
    radius: number,
    yaw?: number,
  ): boolean | undefined;
  height(runner: RaidRunner): number;
  facing(target?: RaidTarget): number;
  /** Express fixed ground in the match frame after a signed number of ticks. */
  groundPointAfter(point: RaidPoint, ticks: number): RaidPoint;
}
export interface DashOptions {
  readonly target?: RaidTarget;
  readonly comboStep?: number;
}
export interface HeroCombat extends CombatRead {
  readonly self: Runner;
  readonly rulesVersion: number;
  readonly tickRate: number;
  skillCooldown(skill: Skill): number;
  record(
    skill: Skill,
    point: RaidPoint,
    phase?: RaidAction['phase'],
    detail?: Pick<RaidAction, 'lines' | 'comboStep' | 'facing' | 'motionImpact'>,
  ): RaidAction;
  haste(slot: number, ticks: number): void;
  strike(
    target: RaidDamageTarget,
    hit: HitRule,
    skill: Skill,
    designated?: boolean,
    contact?: RaidPoint,
  ): void;
  placeField(skill: Skill, center: RaidPoint, radius: number, pulse: FieldPulse): void;
  damageTargetsAlong(
    origin: RaidPoint,
    direction: ShotDirection,
    length: number,
    halfWidth: number,
  ): RaidDamageTarget[];
  isRespawnProtected(target: RaidTarget): boolean;
  dash(skill: Skill, to: RaidPoint, ticks: number, options?: DashOptions): void;
  blink(skill: Skill, to: RaidPoint, aim: RaidPoint): void;
  recordLanding(skill: Skill): RaidPoint;
  finishDash(): void;
  fallFromSkill(): void;
  groundAreaActive(point: RaidPoint, radius: number): boolean;
  counter(skill: Skill): void;
  fire(skill: Skill, direction: ShotDirection, attack: ProjectileAttack): void;
  fireAt(skill: Skill, target: RaidTarget, point: RaidPoint, attack: HomingAttack): void;
  strikeArea(cast: ResolvedCast, attack: AreaAttack): void;
  heal(ally: number, amount: number): void;
  allies(center: RaidPoint, radius: number): number[];
  controlImmune(): boolean;
  barrier(ally: number, amount: number, ticks: number): void;
  guardControl(ally: number, ticks: number): void;
  canTarget(id: RaidDamageTarget): boolean;
}
export interface Hit {
  from: number | null;
  readonly bossLightning?: true;
  target: RaidTarget;
  amount: number;
  skill?: Skill;
  designated?: boolean;
  contact?: RaidPoint;
  rule?: Omit<HitRule, 'powerScale'>;
}
/** Synchronous participant hooks. The defender can consume a hit before attacker modifiers
 * run. Damage-dealt receives the final amount on an opposing runner, after shields. */
export interface HeroEvents {
  readonly releaseSounds?: NamedSlots<RaidSoundId> & { readonly basic: RaidSoundId };
  readonly view?: HeroView;
  readonly deployment?: Deployment;
  onCast?(combat: HeroCombat, skill: Skill): void;
  onTimersAdvanced?(combat: HeroCombat): void;
  onDashEnd?(combat: HeroCombat, center: RaidPoint, target?: RaidTarget): void;
  /** Return true when contact starts a secondary action that delivers the hit. */
  onProjectileContact?(combat: HeroCombat, target: RaidTarget, skill: Skill): boolean;
  onBasicAttack?(combat: HeroCombat): { amount: number; cooldown: number };
  /** A parry can convert the blocked hit to rage at its skill-specific multiplier. */
  onIncomingHit?(
    combat: HeroCombat,
    hit: Hit,
    damageType: RaidAttackEffect['damage'] | undefined,
  ): boolean | { rageMultiplier: number };
  defenseModifiers?(combat: HeroCombat): RaidDefenseModifiers | undefined;
  /** Bonus shared with the source and living teammates. Only the strongest aura applies. */
  magicResistanceAura?(source: CombatRead, recipient: RaidRunner): number;
  onIncomingDamage?(amount: number): number;
  onOutgoingHit?(combat: HeroCombat, hit: Hit, victim?: Runner): number;
  onDamageDealt?(combat: HeroCombat, hit: Hit, victim: Runner, damage: number): void;
  resistsControl?(runner: RaidRunner): boolean;
  /** End an unfinished cast on stun. Return its slot so its animation ends on the same tick. */
  interruptCast?(combat: HeroCombat): Skill | undefined;
  /** Handle life-state reset in place when private cooldowns must survive a knockout. */
  onKnockout?(combat: HeroCombat): void;
  onRespawn?(combat: HeroCombat): void;
  /** All runners have moved. Hits queued here resolve in this same simulation tick. */
  onBeforeHits?(combat: HeroCombat): void;
  /** Already fired rounds keep flying after their owner is knocked out. */
  advanceProjectiles?(combat: HeroCombat): void;
  onTickEnd?(combat: HeroCombat): void;
}
type Slots<T> = readonly [T, T, T, T];
type NamedSlots<T> = Readonly<{ q: T; w: T; e: T; r: T }>;
export interface HeroRuntime {
  readonly events: HeroEvents;
  cast(combat: HeroCombat, cast: ResolvedCast): number | void;
}
export interface HeroDefinition {
  readonly stats: HeroStats;
  readonly skills: Slots<SkillInfo>;
  readonly jump?: PawnJumpProfile;
  skillForVersion?(skill: Skill, version: number): SkillInfo;
  basicReach(runner: RaidRunner, tick: number): number;
  create(): HeroRuntime;
}
interface HeroBuilder<S> {
  withBasicReach(reach: HeroDefinition['basicReach']): HeroBuilder<S>;
  withJump(profile: PawnJumpProfile): HeroBuilder<S>;
  withLegacySkills(before: number, skills: Partial<Record<Skill, HeroSkill<S>>>): HeroBuilder<S>;
  skills(skills: Slots<HeroSkill<S>> | NamedSlots<HeroSkill<S>>): HeroDefinition;
}
// Rules are shared. Only the participant's bound callbacks can reach its private counters.
export function defineHero<S extends HeroEvents>(
  stats: HeroStats,
  create: () => S,
): HeroBuilder<S> {
  let basicReach: HeroDefinition['basicReach'] = () => stats.reach;
  let jump: PawnJumpProfile | undefined;
  let legacy: { before: number; skills: Partial<Record<Skill, HeroSkill<S>>> } | undefined;
  const builder: HeroBuilder<S> = {
    withBasicReach(reach) {
      basicReach = reach;
      return builder;
    },
    withJump(profile) {
      jump = profile;
      return builder;
    },
    withLegacySkills(before, skills) {
      legacy = { before, skills };
      return builder;
    },
    skills(skills) {
      const slots = 'q' in skills ? ([skills.q, skills.w, skills.e, skills.r] as const) : skills;
      const legacySkills = legacy;
      const skillForVersion = (skill: Skill, version: number) =>
        (legacySkills && version < legacySkills.before ? legacySkills.skills[skill] : undefined) ??
        slots[skill];
      return {
        stats,
        skills: slots,
        skillForVersion,
        basicReach,
        ...(jump && { jump }),
        create() {
          const events = create();
          return {
            events,
            cast: (combat, cast) =>
              applySkill(skillForVersion(cast.skill, combat.rulesVersion), combat, cast, events),
          };
        },
      };
    },
  };
  return builder;
}
