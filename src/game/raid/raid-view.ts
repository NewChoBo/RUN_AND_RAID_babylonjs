import type { RaidBattleLoadout } from '#content/raid/draft/draft-loadout.ts';
import type { RaidEquipmentModifiers } from '#content/raid/draft/equipment.ts';
import type { SkillCooldowns } from '../combat/skill-cooldowns.ts';
import type { HeroStats, HeroView } from './heroes/hero-definition.ts';
import type { RaidAttackVisual } from '#content/raid/balance/attack-effects.ts';
import type { RaidDamageSchool } from '#content/raid/balance/defenses.ts';
import type { SkillKind } from './skills/skill-rule.ts';
import type { AirMovement, RaidJumpBehavior, RAID_JUMP_BEHAVIOR } from './movement/air-movement.ts';
import type { RaidMovementInput } from './movement/raid-movement-input.ts';
import type { RaidHero } from './heroes/hero-id.ts';
import type { RaidControl } from './combat/raid-control.ts';
import type { RaidCounter } from './arena/raid-boss.ts';
import type { RaidDirection, RaidProjectile } from './combat/projectiles/raid-projectiles.ts';
import type { RaidHomingShot } from './combat/projectiles/raid-homing-shots.ts';
import type { ProjectileProfile } from './skills/attack-rule.ts';
export interface RaidDash {
  skill: Skill;
  /** Aim at release can differ from travel, for instance for recoil or a wall-clipped dash. */
  facing?: number;
  // Endpoints at cast time. Ground dashes track the road unless a formation target is supplied.
  from: RaidPoint;
  to: RaidPoint;
  elapsed: number;
  ticks: number;
  /** Unbounded aim relative to the wagon. Only the body stops at an arena edge. */
  readonly formationTarget?: RaidPoint;
  target?: RaidTarget;
  readonly aerialVolley?: boolean;
  readonly aerialApexMetres?: number;
  readonly aerialRoadAnchored?: true;
  readonly airSteering?: {
    readonly range: number;
    turn?: { from: RaidPoint; age: number; direction: RaidDirection };
  };
  readonly takeoffHeight?: number;
  readonly struck?: RaidTarget[];
  /** The cast cue receives its impact position only if this dash reaches its finish. */
  readonly landingCueId?: number;
}
/** Positions are metres relative to the moving wagon, +Z in the direction of travel. */
export interface RaidPoint {
  x: number;
  z: number;
}
export type RaidTarget = 'wagon' | number;
export interface RaidKnockout {
  readonly tick: number;
  readonly attacker: number | null;
  readonly victim: number;
  readonly assists: readonly number[];
}
export interface RaidHealingFlight extends Readonly<RaidPoint> {
  readonly started: number;
  readonly arrives: number;
  readonly elevation: number;
  readonly victim: number;
  readonly killer: number;
  readonly target: number;
}
export type RaidMovementPing = 'advance' | 'retreat';
export type RaidPing = RaidMovementPing | 'enemy1' | 'enemy2';
type RaidCall = Readonly<
  { from: number; until: number } & ({ target: RaidTarget } | { movement: RaidMovementPing })
>;
/** Effective HP delta and barrier absorption at contact. A null source is the boss. */
export interface RaidHealthChange extends Readonly<RaidPoint> {
  readonly visual: RaidAttackVisual;
  readonly skill?: Skill | 'basic';
  /** Which defense applies to the contact. Wagon and boss hits bypass runner defenses. */
  readonly school?: RaidDamageSchool;
  readonly beforeDefense?: number;
  readonly afterDefense?: number;
  readonly absorbed?: number;
  /** Presentation weight of damage that reached HP after defense and absorption. */
  readonly impact?: 'light' | 'heavy' | 'repeated';
  readonly tick: number;
  /** KO recovery is applied with the kill, but the number and crosses arrive with the energy. */
  readonly displayTick?: number;
  readonly from: number | null;
  readonly target: RaidTarget;
  readonly amount: number;
  readonly elevation: number;
}
export type Skill = 0 | 1 | 2 | 3;
export interface RaidAim {
  kind: SkillKind;
  flight?: Pick<ProjectileProfile, 'angles' | 'guide' | 'contact'>;
  /** End of the dash in the wagon frame at arrival, when an aim is available. */
  dash?: { ticks: number; aerialVolley?: boolean; end: RaidPoint | null };
  blinkEnd?: RaidPoint;
  /** Runner's bounded landing position in cast-time road coordinates. */
  landing?: RaidPoint;
  /** Leap impact in the wagon frame on arrival. Older versions used the selected tile. */
  landingImpact?: RaidPoint;
  status: 'needDirection' | 'ready' | 'needTarget' | 'outOfRange' | 'invalidGround' | 'unavailable';
  origin: Readonly<RaidPoint>;
  point: Readonly<RaidPoint> | null;
  range: number;
  radius: number;
  distance: number | null;
  target?: RaidTarget;
  count?: number;
  allies?: number;
}
export type Team = 0 | 1;
export interface RaidAction {
  readonly visual: RaidAttackVisual;
  readonly facing?: number;
  readonly fieldTicks?: number;
  readonly basicSpeed?: number;
  readonly cancelledAt?: number;
  readonly releaseTick?: number;
  /** Caster's position when a delayed area hit lands. */
  readonly impactOrigin?: Readonly<RaidPoint>;
  /** A motion impact is sampled once from the caster when it actually activates. */
  readonly motionImpact?: 'pending' | { tick: number; point: Readonly<RaidPoint>; height: number };
  readonly comboStep?: number;
  readonly lines?: readonly { from: RaidPoint; to: RaidPoint }[];
  readonly id: number;
  readonly tick: number;
  readonly slot: number;
  readonly hero: RaidHero;
  readonly skill: Skill | 'basic';
  readonly phase?: 'ground' | 'dash' | 'spin';
  readonly from: Readonly<RaidPoint>;
  readonly to: Readonly<RaidPoint>;
  // Capture the footprint at emission so later buffs or movement cannot resize an old impact.
  readonly footprint?: { readonly radius: number; readonly halfAngle?: number };
  readonly fromY: number;
  readonly toY: number;
}

export interface RaidPawn extends RaidPoint, RaidControl {
  slot: number;
  team: Team;
  hp: number;
  respawn: number;
  respawnInvulnerableUntil: number;
  shield: number;
  barrier: { amount: number; readonly capacity?: number; until: number } | null;
  hasteTicks: number;
  controlGuardUntil: number;
}

export interface Runner extends RaidPawn, RaidMovementInput, SkillCooldowns {
  readonly runLimitX: number;
  readonly [RAID_JUMP_BEHAVIOR]?: RaidJumpBehavior;
  trainingDummy?: true;
  air: AirMovement | null;
  jetFuel?: number;
  readonly spinTicks: number;
  spin: {
    skill: Skill;
    remaining: number;
    duration: number;
    interval: number;
    radius: number;
    cancelCue?: RaidAction & { cancelledAt?: number };
  } | null;
  dash: RaidDash | null;
  readonly heroView: HeroView;
  hero: RaidHero;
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
  readonly rageLoadout: RaidBattleLoadout;
  readonly modifiers: RaidEquipmentModifiers;
  readonly stats: HeroStats;
  lastStrike: RaidTarget | null;
  lastWard: number | null;
  retreat: boolean;
  appliedBrake: number;
  jumping: number;
  // Both endpoints describe fixed road positions in the wagon frame at takeoff.
  leap: Readonly<{
    skill: Skill;
    from: Readonly<RaidPoint>;
    to: Readonly<RaidPoint>;
    elapsed: number;
  }> | null;
  basic: number;
  readonly slowed: number;
  /** Height at impact, sampled before a knock-up replaces the current airborne motion. */
  launchFromHeight?: number;
  kills: number;
  wagonDamage: number;
  deaths: number;
  assists: number;
}
/** Aiming at a protected runner is allowed. Status and damage are checked on contact. */
export function raidRespawnProtected(
  target: (RaidPoint & { readonly respawnInvulnerableUntil?: number }) | undefined,
  tick: number,
) {
  return tick < (target?.respawnInvulnerableUntil ?? 0);
}
export const RAID_VIEW_MOTION = Symbol('raid view motion');
export interface RaidViewMotion {
  raidRunnerHeight(runner: RaidRunner, subtick?: number): number;
  raidRunnerPositionAfter(runner: RaidRunner, ticks: number): RaidPoint;
  raidMovementFacing(runner: RaidRunner): number;
}

export type RaidRunner = Readonly<Omit<Runner, 'cooldowns'>> & {
  readonly [RAID_VIEW_MOTION]?: RaidViewMotion;
  readonly cooldowns: readonly number[];
};
export interface RaidTraining {
  dummySlot: number;
  lastDamage: number;
  totalDamage: number;
}

export interface RaidView {
  readonly training?: Readonly<RaidTraining>;
  readonly homingShots: readonly RaidHomingShot[];
  readonly healingFlights: readonly RaidHealingFlight[];
  readonly healthChanges: readonly RaidHealthChange[];
  readonly knockouts: readonly RaidKnockout[];
  readonly calls: readonly (RaidCall | null)[];
  readonly projectiles: readonly RaidProjectile[];
  /** Last position of each shot that ended on this tick. Zero remaining travel prevents overshoot. */
  readonly endedProjectiles: readonly RaidProjectile[];
  readonly actions: readonly RaidAction[];
  readonly runners: readonly RaidRunner[];
  readonly damage: readonly number[];
  readonly leadChanges: number;
  readonly tick: number;
  readonly result: Readonly<{ reason: 'destruction' | 'time'; winner: Team | 'draw' }> | null;
  readonly hazard: RaidCounter | null;
}

export function raidHasWagon(view: Pick<RaidView, 'training'>) {
  return !view.training;
}

export function activeTeamCall(view: RaidView, team: Team) {
  const call = view.calls[team];
  return call && !view.result && view.tick < call.until ? call : null;
}
