import type { RaidBattleLoadout } from '#content/raid/draft/draft-loadout.ts';
import { enemySlots, raidSpawn } from '#content/raid/session/match-format.ts';
import { advanceSkillCooldowns, startSkillCooldown } from '../combat/skill-cooldowns.ts';
import type { CombatTerrain } from '../combat/combat-terrain.ts';
import { CombatTick } from '../combat/combat-tick.ts';
import {
  attackTiming,
  attackFrameTicks,
  projectileReleaseTicks,
  skillRecoveryTicks,
} from '#content/raid/balance/attack-timing.ts';
import {
  actionLocked,
  advanceSilenceAndSlows,
  advanceStunAndStagger,
  stun,
} from './combat/raid-control.ts';
import { RAID_RULES_VERSION } from './raid-version.ts';
import { advanceRaidAir, RAID_JUMP_BEHAVIOR, startRaidJump } from './movement/air-movement.ts';
import { readRaidMovementInput, type RaidMovementInput } from './movement/raid-movement-input.ts';
import { triggerAttack } from '../combat/skill-execution.ts';
import { isDirectionalDash } from '../combat/skill-rule.ts';
import { measureSkill } from './skills/skill-range.ts';
import { strikeAlongDash } from './skills/dash-path.ts';
import { areaRadius, areaTargets, inAttackLane } from '../combat/attack-area.ts';
import {
  attackArea,
  attackWindupTicks,
  type HitRule,
  type AreaAttack,
} from '../combat/attack-rule.ts';
import { RaidProjectiles, type RaidDirection } from './combat/projectiles/raid-projectiles.ts';
import { raidProjectileTargets } from './combat/projectiles/raid-projectile-targets.ts';
import { HomingShots } from '../combat/homing-shots.ts';
import { raidHomingAimPoint } from './combat/projectiles/raid-homing-shots.ts';
import { RaidFields } from './combat/active-fields.ts';
import {
  deployableActive,
  type DeploymentTargetId,
  type Deployable,
} from '../combat/deployables.ts';
import { isDeploymentTarget, type RaidDamageTarget } from './combat/raid-deployables.ts';
import { advanceRaidDisplacement } from './combat/displacement.ts';
import { RaidHitResolution } from './combat/hit-resolution.ts';
import { RaidActionTimeline } from './combat/raid-action-timeline.ts';
import { RaidBoss } from './arena/raid-boss.ts';
import { RaidWagonContest } from './arena/wagon-contest.ts';
import {
  inBasicAttackArc,
  inRaidSight,
  raidAimPullback,
  RAID_BASIC_HALF_ANGLE,
  visibleWagonSide,
} from './movement/raid-sight.ts';
import { WAGON_BODY, wagonCenter, wagonTarget } from './arena/wagon.ts';
import {
  raidActiveAction,
  raidActionFacing,
  raidAimFacing,
  raidFacing,
  raidPointFacing,
} from './movement/raid-facing.ts';
import {
  raidHeroDefinition,
  raidBasicReach,
  raidAimKind,
  raidReducedCooldown,
  canUseRaidSkill,
  raidSkill,
  raidSkillCooldown,
} from './heroes/hero-catalog.ts';
import type { RaidHero } from './heroes/hero-id.ts';
import type { DashOptions, HeroCombat, HeroStats, HeroRuntime } from '../heroes/hero-definition.ts';
import { castInput, resolveSkill, type TargetRead } from './skills/skill-targeting.ts';
import { LastAim } from './skills/last-aim.ts';
import { createRaidRunnerRoster } from './session/raid-runner-roster.ts';
import {
  RAID_HZ,
  raidLeapTicks,
  RAID_PING_VISIBLE_TICKS,
  raidRespawnProtectionTicks,
  RAID_TARGETS,
  isSupportedRaidTickRate,
  raidTicksAtRate,
  raidRoundTicks,
  distance,
} from './raid-rules.ts';
import {
  RAID_FRONT_Z,
  RAID_REAR_Z,
  fallFromRaidSkill,
  raidBrakeAfter,
  raidGroundPointAfter,
  interruptRaidTravel,
  limitRaidPlacement,
  planRaidDash,
  raidRunnerHeight,
  raidRunnerPositionAfter,
  steerRaidAerialDash,
} from './movement/runner-motion.ts';
import { raidHasWagon, raidRespawnProtected, type RaidPing } from './raid-view.ts';
import type {
  RaidAction,
  RaidAim,
  RaidPoint,
  RaidRunner,
  RaidTarget,
  RaidTraining,
  RaidView,
  Runner,
  Skill,
  Team,
} from './raid-view.ts';

export { raidBossBonusPercent } from './arena/wagon-contest.ts';
export type { RaidHero } from './heroes/hero-id.ts';
export { HERO_IDS } from './heroes/hero-id.ts';
export {
  HEROES,
  raidAimKind,
  raidBasicReach,
  raidRunnerAimKind,
  canUseRaidSkill,
  isRaidLeap,
} from './heroes/hero-catalog.ts';
export {
  RAID_HZ,
  RAID_LEAP_TICKS,
  raidRespawnTicks,
  ROUND_TICKS,
  SKILL_COOLDOWNS,
  WAGON,
  WAGON_HP,
} from './raid-rules.ts';
export * from './movement/runner-motion.ts';
export type {
  RaidAction,
  RaidAim,
  RaidPoint,
  RaidRunner,
  RaidTarget,
  RaidView,
  Skill,
} from './raid-view.ts';
type CombatSample = Array<RaidPoint & { height: number }> | null;
type CombatInput = { guidedSlot?: number; aimYaw?: number };

export interface RaidMatchOptions {
  readonly tickRate?: number;
}

export const standardAspect = 16 / 9;
/** The authority advances exactly one tick per step. All damage in a tick resolves together. */
export class RaidMatch implements RaidView {
  #training?: RaidTraining;
  get training(): RaidView['training'] {
    return this.#training;
  }
  static trainingRoster(hero: RaidHero) {
    // Rend has equal physical and magical defense and no passive response to an incoming hit.
    return [hero, 'rend'] as const;
  }
  static trainingGround(hero: RaidHero, playerAspect?: () => number) {
    const match = new RaidMatch(RaidMatch.trainingRoster(hero), playerAspect);
    const [player, dummy] = match.#runners as [Runner, Runner];
    player.x = 0;
    player.z = RAID_FRONT_Z;
    // In the chase view the player must not hide the target. Keep it inside the melee cone.
    dummy.x = 1.35;
    dummy.z = RAID_FRONT_Z + 1.7;
    player.rage = 100;
    dummy.team = 1;
    dummy.trainingDummy = true;
    match.#training = {
      dummySlot: dummy.slot,
      lastDamage: 0,
      totalDamage: 0,
    };
    return match;
  }
  static combatPractice(hero: RaidHero, terrain: CombatTerrain, targets: readonly RaidPoint[]) {
    const match = new RaidMatch([hero, ...targets.map(() => 'rend' as const)]);
    match.#terrain = terrain;
    match.#targetSlots = match.#runners.map((runner) => runner.slot);
    Object.assign(match.#runners[0]!, { x: 0, z: 0, rage: 100 });
    targets.forEach((point, index) => {
      Object.assign(match.#runners[index + 1]!, point, { trainingDummy: true, team: 1 });
    });
    match.#training = { dummySlot: 1, lastDamage: 0, totalDamage: 0 };
    return match;
  }

  #terrain?: CombatTerrain;
  #targetSlots: readonly RaidTarget[] = RAID_TARGETS;
  readonly rulesVersion: number;
  readonly #runners: Runner[];
  readonly #heroes: HeroRuntime[];
  readonly #contexts: (HeroCombat & TargetRead)[];
  readonly #lastAim: LastAim[];

  readonly #playerAspect: () => number;

  readonly #contest: RaidWagonContest;
  readonly #combatTick: CombatTick<CombatSample, CombatInput>;
  readonly #calls: Array<RaidView['calls'][number]> = [null, null];
  get calls(): RaidView['calls'] {
    return this.#calls;
  }
  readonly #boss = new RaidBoss();
  readonly #bossHit = (slot: number, amount: number, stunTicks: number) => {
    this.#hits.enqueue({
      from: null,
      bossLightning: true,
      target: slot,
      amount,
      rule: { control: [stun(stunTicks)] },
    });
  };
  readonly #hits: RaidHitResolution;
  readonly #projectiles = new RaidProjectiles();
  readonly #homingShots = new HomingShots<RaidHero, Skill, RaidTarget>();
  readonly #timeline: RaidActionTimeline;
  get projectiles() {
    return this.#projectiles.active;
  }
  get homingShots() {
    return this.#homingShots.shots;
  }
  get endedProjectiles() {
    return this.#projectiles.ended;
  }
  readonly #fields = new RaidFields((point, ticks) =>
    this.#terrain ? point : raidGroundPointAfter(point, ticks, this.tickRate),
  );
  get actions(): readonly RaidAction[] {
    return this.#timeline.actions;
  }
  constructor(
    hero: RaidHero | readonly RaidHero[] = 'hammer',
    playerAspect: () => number = () => standardAspect,
    loadouts: readonly RaidBattleLoadout[] = [],
    statOverrides?: Readonly<Partial<Record<number, Partial<HeroStats>>>>,
    rulesVersion = RAID_RULES_VERSION,
    { tickRate = RAID_HZ }: RaidMatchOptions = {},
  ) {
    if (!isSupportedRaidTickRate(tickRate)) throw new RangeError('Unsupported raid tick rate');
    this.#contest = new RaidWagonContest(raidRoundTicks(tickRate));
    this.#combatTick = new CombatTick<CombatSample, CombatInput>(tickRate, {
      prepare: () => this.#prepareCombatTick(),
      move: (sample) => this.#advanceRunnerMovement(sample),
      act: (sample, { guidedSlot, aimYaw }) =>
        this.#advanceRunnerActions(sample, guidedSlot, aimYaw),
      beforeContacts: ({ guidedSlot }) => this.#advanceBeforeContacts(guidedSlot !== undefined),
      projectiles: (sample) => this.#advanceProjectiles(sample),
      homingShots: () => this.#advanceHomingShots(),
      fields: () => this.#fields.step(this.tick, this.#contexts),
      releaseWindups: (afterHits) => this.#timeline.releaseDue(this.tick, afterHits),
      resolveHits: () => {
        this.#hits.resolve(this.tick);
        this.#recordTrainingDamage();
      },
      finish: () => this.#finishCombatTick(),
    });
    this.rulesVersion = rulesVersion;
    const { runners, runtimes } = createRaidRunnerRoster(hero, loadouts, statOverrides, tickRate);
    this.#runners = runners;
    this.#heroes = runtimes;
    this.#timeline = new RaidActionTimeline(runners, runtimes);
    this.#contexts = this.#runners.map((r) => this.#combat(r));
    this.#lastAim = runners.map(() => new LastAim());
    this.#hits = new RaidHitResolution(
      this.#contexts,
      (slot) => this.#heroes[slot]!.events,
      (slot) => {
        this.#homingShots.loseTarget(slot);
        this.#timeline.cancelPendingFields(slot, this.tick);
        this.#lastAim[slot] = new LastAim();
        for (const aim of this.#lastAim) aim.forgetTarget(slot);
        const events = this.#heroes[slot]!.events;
        if (events.onKnockout) return events.onKnockout(this.#contexts[slot]!);
        events.deployment?.clear();
        this.#heroes[slot] = raidHeroDefinition(this.#runners[slot]!.hero).create();
      },
      this.#contest,
      (id) => this.#deployable(id),
    );
    this.#playerAspect = playerAspect;
  }
  get runners(): readonly RaidRunner[] {
    return this.#runners;
  }
  get playerAspect() {
    const aspect = this.#playerAspect();
    return Number.isFinite(aspect) && aspect > 0 ? aspect : standardAspect;
  }
  get damage(): readonly number[] {
    return this.#contest.damage;
  }
  get healthChanges() {
    return this.#hits.healthChanges;
  }
  get knockouts() {
    return this.#hits.knockouts;
  }
  get healingFlights() {
    return this.#hits.healingFlights;
  }
  get leadChanges() {
    return this.#contest.leadChanges;
  }
  get tickRate() {
    return this.#combatTick.tickRate;
  }
  get tick() {
    return this.#combatTick.tick;
  }
  get result() {
    return this.#contest.result;
  }
  get hazard(): RaidView['hazard'] {
    return this.#boss.counter;
  }
  #active(slot: number) {
    const r = this.#runners[slot];
    return r && !r.trainingDummy && !r.respawn && !this.result ? r : undefined;
  }
  move(slot: number, side: number, brake: number, heading: number | boolean = false) {
    const input = readRaidMovementInput(
      typeof heading === 'number'
        ? { side, brake, yaw: heading }
        : { side, brake, retreat: heading },
    );
    return input !== null && this.applyMovement(slot, input);
  }
  applyMovement(slot: number, input: RaidMovementInput) {
    const r = this.#active(slot);
    if (!r) return false;
    r.side = input.side;
    r.brake = input.brake;
    r.yaw = input.yaw;
    if (r.dash?.airSteering) steerRaidAerialDash(r);
    return true;
  }
  jump(slot: number, held?: boolean) {
    const r = this.#active(slot);
    return !!r && startRaidJump(r, held);
  }
  #position(
    r: Runner,
    target: RaidDamageTarget,
    from: RaidPoint = r,
  ): RaidPoint | Runner | undefined {
    if (target === wagonTarget.id)
      return raidHasWagon(this) ? wagonTarget.aimPoint(from, this.tick) : undefined;
    if (isDeploymentTarget(target)) {
      const deployable = this.#deployable(target);
      return deployable &&
        deployable.vitals.team !== r.team &&
        deployableActive(deployable, this.tick)
        ? deployable
        : undefined;
    }
    const other = this.#runners[target];
    return other && other.team !== r.team && !other.respawn ? other : undefined;
  }
  #visibleTarget(r: Runner, target: RaidDamageTarget, pullback = 0) {
    const point = this.#position(r, target);
    if (!point) return;
    if (target === 'wagon') return this.#visibleWagonSide(r, point, pullback);
    if ('heroView' in point && (point.heroView.concealedUntil ?? 0) > this.tick) return;
    const height = 'jumping' in point ? 1 + raidRunnerHeight(point) : 1;
    if (this.#inSight(r, point, height, pullback)) return point;
  }
  #visibleWagonSide(r: Runner, near: RaidPoint, pullback = 0) {
    const farZ = wagonCenter(this.tick).z + WAGON_BODY.halfDepth;
    return visibleWagonSide(
      r,
      near,
      farZ,
      r.slot === 0 ? this.playerAspect : standardAspect,
      pullback,
    );
  }
  #inSight(r: Runner, point: RaidPoint, height: number, pullback: number) {
    if (this.#terrain) return true;
    // Bots see their own chase view, independently of the local player's device.
    return inRaidSight(
      r,
      point,
      height,
      r.slot === 0 ? this.playerAspect : standardAspect,
      pullback,
    );
  }
  canAimGround(slot: number, point: RaidPoint, skill: Skill = 2) {
    const r = this.#active(slot);
    if (!r) return false;
    const kind = raidSkill(r.hero, skill, this.rulesVersion).kind;
    return (
      (kind === 'field' || kind === 'leap') &&
      distance(r, point) <= this.skillRange(slot, skill).range
    );
  }
  #wardInRange(slot: number, ally: number, range: number) {
    const caster = this.#active(slot);
    const recipient = this.#active(ally);
    return (
      !!caster &&
      !!recipient &&
      recipient.team === caster.team &&
      distance(caster, recipient) <= range &&
      (slot === ally ||
        this.#inSight(caster, recipient, 1 + raidRunnerHeight(recipient), raidAimPullback('ward')))
    );
  }
  canShield(slot: number, ally: number) {
    const caster = this.#active(slot);
    return (
      !!caster &&
      raidHeroDefinition(caster.hero).skills.some(
        (rule) =>
          (rule.kind === 'ward' || (rule.kind === 'target' && rule.allyEffect)) &&
          this.#wardInRange(slot, ally, rule.range),
      )
    );
  }
  canTarget(slot: number, target: RaidTarget) {
    return !this.#runners[slot]?.respawn && this.canSeeTarget(slot, target);
  }
  canSeeTarget(slot: number, target: RaidTarget) {
    const r = this.#runners[slot];
    return !!r && !this.result && !!this.#visibleTarget(r, target);
  }
  #areaTargets(r: Runner, center: RaidPoint, radius: number) {
    return this.#targetSlots.filter((id) => {
      const point = this.#position(r, id, center);
      return point && distance(center, point) <= radius;
    });
  }
  #damageableDeployables(excludeTeam?: Team) {
    const targets: Deployable[] = [];
    for (const { events } of this.#heroes) {
      for (const deployable of events.deployment?.items ?? []) {
        if (deployable.vitals.team !== excludeTeam && deployableActive(deployable, this.tick))
          targets.push(deployable);
      }
    }
    return targets;
  }
  #deployable(id: DeploymentTargetId) {
    for (const { events } of this.#heroes) {
      const deployable = events.deployment?.items.find((item) => item.targetId === id);
      if (deployable) return deployable;
    }
  }
  #inHealingArea(caster: Runner, ally: Runner, center: RaidPoint, radius: number) {
    return !ally.respawn && ally.team === caster.team && distance(ally, center) <= radius;
  }
  #combat(r: Runner): HeroCombat & TargetRead {
    return {
      self: r,
      terrain: () => this.#terrain,
      rulesVersion: this.rulesVersion,
      tickRate: this.tickRate,
      stats: r.stats,
      skillCooldown: (skill) =>
        raidReducedCooldown(
          raidSkillCooldown(r.hero, skill, r.rageLoadout, this.tickRate),
          r.modifiers,
        ),
      tick: () => this.tick,
      position: (id, from) => this.#position(r, id, from),
      ally: (id) => {
        const ally = this.#runners[id];
        return ally?.team === r.team && !ally.respawn ? ally : undefined;
      },
      enemies: (p, radius) => this.#areaTargets(r, p, radius),
      opponentCount: (center, radius) => {
        let count = 0;
        for (const opponent of this.#runners)
          if (opponent.team !== r.team && !opponent.respawn && distance(center, opponent) <= radius)
            count++;
        return count;
      },
      isObjective: (target) => target === 'wagon',
      damageTargets: (p, radius) => {
        const targets: RaidDamageTarget[] = this.#areaTargets(r, p, radius);
        for (const deployable of this.#damageableDeployables(r.team))
          if (distance(p, deployable) <= radius) targets.push(deployable.targetId);
        return targets;
      },
      damageTargetsAlong: (origin, direction, length, halfWidth) => {
        const { dx, dz } = direction;
        const end = { x: origin.x + dx * length, z: origin.z + dz * length };
        const candidates = this.#contexts[r.slot]!.damageTargets(origin, length + halfWidth);
        return candidates.filter((target) => {
          if (target === wagonTarget.id)
            return wagonTarget.segmentContact(origin, end, this.tick) !== null;
          return inAttackLane(origin, this.#position(r, target)!, direction, length, halfWidth);
        });
      },
      isRespawnProtected: (target) => raidRespawnProtected(this.#position(r, target), this.tick),
      sectorTargetContact: (target, center, halfAngle, radius, yaw) => {
        if (target !== 'wagon') return undefined;
        if (yaw !== undefined) return false;
        const contact = wagonTarget.sectorContact(center, this.tick, halfAngle);
        return contact !== null && distance(center, contact) <= radius;
      },
      allies: (p, radius) =>
        this.#runners
          .filter((ally) => this.#inHealingArea(r, ally, p, radius))
          .map((ally) => ally.slot),
      controlImmune: () =>
        raidRespawnProtected(r, this.tick) ||
        r.controlGuardUntil > this.tick ||
        !!this.#heroes[r.slot]!.events.resistsControl?.(r),
      height: raidRunnerHeight,
      groundPointAfter: (point, ticks) =>
        this.#terrain ? point : raidGroundPointAfter(point, ticks, this.tickRate),
      groundAreaActive: (point, radius) =>
        this.#terrain
          ? distance(point, this.#terrain.bound(point)) <= radius
          : point.z + radius >= RAID_REAR_Z,
      targetPoint: (id, from = r) => {
        if (id !== 'wagon') return this.#runners[id] ?? null;
        if (!raidHasWagon(this)) return null;
        const nearest = wagonTarget.aimPoint(from, this.tick);
        return this.#visibleWagonSide(r, nearest, raidAimPullback('target')) ?? nearest;
      },
      canTarget: (id) =>
        !!this.#active(r.slot) && !!this.#visibleTarget(r, id, raidAimPullback('target')),
      canShield: (id, range) => this.#wardInRange(r.slot, id, range),
      alliesInArea: (p, radius) =>
        this.#runners.filter((ally) => this.#inHealingArea(r, ally, p, radius)).length,
      facing: (target = r.slot) =>
        target === 'wagon'
          ? 0
          : ((this.#terrain ? raidActionFacing : raidFacing)(
              this.#runners[target]!,
              raidActiveAction(this.#timeline.actions, target, this.tick),
            ) ?? this.#runners[target]!.yaw),
      record: (skill, p, phase, detail) =>
        this.#timeline.record(this.#contexts[r.slot]!, skill, p, phase, detail),
      haste: (id, ticks) => {
        this.#runners[id]!.hasteTicks = raidTicksAtRate(ticks, this.tickRate);
      },
      strike: (id, hit, skill, designated, contact) => {
        this.#strike(r, id, r.stats.power * hit.powerScale, skill, designated, hit, contact);
      },
      placeField: (skill, point, radius, pulse) =>
        this.#fields.place(
          r.slot,
          skill,
          this.tick,
          point,
          radius,
          this.tickRate === RAID_HZ
            ? pulse
            : {
                ...pulse,
                intervalTicks: raidTicksAtRate(pulse.intervalTicks, this.tickRate),
              },
        ),
      dash: (skill, to, ticks, options) => this.#startDash(r, skill, to, ticks, options),
      blink: (skill, point, aim) => {
        const cue = this.#timeline.record(this.#contexts[r.slot]!, skill, aim);
        const to = this.#terrain?.bound(point) ?? limitRaidPlacement(point, 0, r.runLimitX);
        r.displacement = undefined;
        r.x = to.x;
        r.z = to.z;
        cue.motionImpact = { point: to, tick: this.tick, height: raidRunnerHeight(r) };
      },
      recordLanding: (skill) => this.#recordLanding(r, skill, r),
      finishDash: () => this.#finishDash(r),
      fallFromSkill: () => fallFromRaidSkill(r),
      counter: (skill) => this.#impact(r, skill, 'counter'),
      fire: (skill, direction, attack) => {
        const profile = attack.flight;
        const cue = this.#timeline.record(this.#contexts[r.slot]!, skill, {
          x: r.x + direction.dx * profile.reach,
          z: r.z + direction.dz * profile.reach,
        });
        const release = () => this.#projectiles.launch(r, skill, direction, attack, this.tickRate);
        this.#timeline.scheduleRelease(
          cue,
          this.tick,
          attackWindupTicks(attack, this.tickRate) ??
            projectileReleaseTicks(r.hero, skill, this.rulesVersion, this.tickRate),
          release,
          true,
        );
      },
      fireAt: (skill, target, point, attack) => {
        const cue = this.#timeline.record(this.#contexts[r.slot]!, skill, point);
        this.#timeline.scheduleRelease(
          cue,
          this.tick,
          attackWindupTicks(attack, this.tickRate) ??
            projectileReleaseTicks(r.hero, skill, this.rulesVersion, this.tickRate),
          () => {
            if (this.#position(r, target))
              this.#homingShots.launch(
                r.slot,
                r.hero,
                { x: r.x, z: r.z, height: raidRunnerHeight(r) + 1 },
                this.tick,
                this.tickRate,
                target,
                skill,
                attack,
                r.hero === 'hammer'
                  ? ({ x, z, height }) => {
                      cue.motionImpact = { tick: this.tick, point: { x, z }, height };
                    }
                  : undefined,
              );
            else cue.cancelledAt = this.tick;
          },
          true,
        );
      },
      strikeArea: (cast, attack) => {
        const c = this.#contexts[r.slot]!;
        if (r.hero === 'hammer' && cast.skill === 0) {
          const cue = this.#timeline.actions.at(-1)!;
          const contact = attackFrameTicks(attackTiming.hammer.slamContact, this.tickRate);
          this.#timeline.scheduleRelease(cue, this.tick, contact, () => {
            const center = { x: r.x, z: r.z };
            cue.impactOrigin = center;
            for (const id of areaTargets(c, attack.area, center, cast.radius))
              c.strike(id, attack.hit, cast.skill);
          });
        } else {
          for (const id of cast.enemies) c.strike(id, attack.hit, cast.skill);
        }
      },
      heal: (id, amount) => this.#hits.heal(this.tick, r, id, amount),
      barrier: (id, amount, ticks) => {
        this.#runners[id]!.barrier = {
          amount,
          capacity: amount,
          until: this.tick + raidTicksAtRate(ticks, this.tickRate),
        };
      },
      guardControl: (id, ticks) => {
        const ally = this.#runners[id]!;
        ally.controlGuardUntil = Math.max(
          ally.controlGuardUntil,
          this.tick + raidTicksAtRate(ticks, this.tickRate),
        );
      },
    };
  }
  skillRange(slot: number, skill: Skill) {
    const combat = this.#contexts[slot]!;
    return measureSkill(raidSkill(combat.self.hero, skill, this.rulesVersion), combat, skill);
  }
  previewSkill(slot: number, skill: Skill, ground: RaidPoint | null, target?: RaidTarget): RaidAim {
    const c = this.#contexts[slot]!;
    return resolveSkill(
      c,
      raidSkill(c.self.hero, skill, this.rulesVersion),
      skill,
      !!this.#active(slot) && canUseRaidSkill(c.self, skill, this.rulesVersion),
      ground,
      target,
    ).preview;
  }
  callTarget(slot: number, intent: RaidTarget | RaidPing) {
    const r = this.#runners[slot];
    if (!r || this.result || this.#training) return false;
    const until = this.tick + raidTicksAtRate(RAID_PING_VISIBLE_TICKS, this.tickRate);
    if (intent === 'advance' || intent === 'retreat') {
      this.#calls[r.team] = { from: slot, movement: intent, until };
    } else {
      const portrait = intent === 'enemy1' || intent === 'enemy2';
      const target = portrait ? enemySlots[r.team][intent === 'enemy1' ? 0 : 1] : intent;
      if (!(portrait ? this.#position(r, target) : this.#visibleTarget(r, target))) return false;
      this.#calls[r.team] = { from: slot, target, until };
    }
    return true;
  }
  #repeatInput(slot: number, skill: Skill) {
    const c = this.#contexts[slot];
    if (!c || raidAimKind(c.self.hero, skill, this.rulesVersion) === 'pulse') return undefined;
    return this.#lastAim[slot]!.input(
      c,
      raidSkill(c.self.hero, skill, this.rulesVersion),
      this.skillRange(slot, skill).range,
    );
  }
  previewRepeat(slot: number, skill: Skill) {
    const aim = this.#repeatInput(slot, skill);
    if (aim === undefined) return null;
    const r = this.#runners[slot]!;
    const input = castInput(raidSkill(r.hero, skill, this.rulesVersion), r, aim)!;
    return this.previewSkill(slot, skill, input.point, input.target);
  }
  repeatCast(slot: number, skill: Skill) {
    const aim = this.#repeatInput(slot, skill);
    return aim !== undefined && this.cast(slot, skill, aim);
  }
  #strike(
    r: Runner,
    target: RaidDamageTarget,
    amount: number,
    skill?: Skill,
    designated = false,
    rule?: HitRule,
    contact?: RaidPoint,
  ) {
    const point = this.#position(r, target);
    if (!point) return;
    if (isDeploymentTarget(target)) this.#hits.enqueue({ from: r.slot, target, amount });
    else this.#hits.enqueue({ from: r.slot, target, amount, skill, designated, rule, contact });
  }
  #interruptStunnedCast(r: Runner) {
    const cast = this.#heroes[r.slot]!.events.interruptCast?.(this.#contexts[r.slot]!);
    const travel = (r.dash ?? r.leap)?.skill;
    for (const skill of [cast, travel])
      if (skill !== undefined) this.#timeline.cancelSkill(r.slot, skill, this.tick);
  }
  #startDash(r: Runner, skill: Skill, point: RaidPoint, ticks: number, options?: DashOptions) {
    // A contact can be a live runner. Keep the endpoint in the road frame at release.
    const desired = { x: point.x, z: point.z };
    const rule = raidSkill(r.hero, skill, this.rulesVersion);
    const directionalDash = isDirectionalDash(rule) ? rule : undefined;
    const { to, aerialVolley, aerialRoadAnchored, formationTarget } = planRaidDash(
      r,
      desired,
      ticks,
      {
        aerialVolley: directionalDash?.aerialVolley,
        travelFrame: 'travelFrame' in rule ? rule.travelFrame : undefined,
      },
      this.#terrain,
    );
    const takeoffHeight = aerialVolley ? raidRunnerHeight(r) : undefined;
    if (aerialVolley) {
      r.jumping = 0;
      r.air = null;
    }
    const facing = raidPointFacing(r, desired);
    const cue = this.#timeline.record(this.#contexts[r.slot]!, skill, to, 'dash', {
      facing,
      comboStep: options?.comboStep,
    });
    const attack = rule.attack;
    if (
      (attack.kind === 'direct' && attack.on === 'dashEnd') ||
      ('dashImpact' in rule && rule.dashImpact)
    )
      cue.motionImpact = 'pending';
    const struck = attack.kind === 'dashPath' ? [] : undefined;
    r.dash = {
      skill,
      facing,
      from: { x: r.x, z: r.z },
      to,
      elapsed: 0,
      ticks,
      formationTarget,
      target: options?.target,
      struck,
      aerialVolley,
      aerialRoadAnchored,
      aerialApexMetres: directionalDash?.aerialApexMetres,
      smoothAerialLift: aerialVolley && this.rulesVersion >= 64 ? true : undefined,
      airSteering: directionalDash?.airSteering ? { range: distance(r, desired) } : undefined,
      takeoffHeight,
      landingCueId: cue.motionImpact === 'pending' ? cue.id : undefined,
    };
  }
  cast(slot: number, skill: Skill, aim?: RaidPoint | RaidTarget | RaidDirection) {
    const r = this.#active(slot);
    if (!r || ![0, 1, 2, 3].includes(skill) || !canUseRaidSkill(r, skill, this.rulesVersion))
      return false;
    const rule = raidSkill(r.hero, skill, this.rulesVersion);
    const input = castInput(rule, r, aim);
    if (!input) return false;
    if (r.spin?.cancelCue) {
      r.spin.cancelCue.cancelledAt = this.tick;
      r.spin = null;
      return true;
    }
    const c = this.#contexts[slot]!;
    const { resolved, preview } = resolveSkill(
      c,
      rule,
      skill,
      true,
      input.point,
      input.target,
      input.direction,
    );
    if (!resolved) return false;
    this.#lastAim[slot]!.remember(c, preview.kind, resolved);
    const hero = this.#heroes[slot]!;
    const spendRage = skill === 3 && !rule.noRageCost && !r.heroView.ultimateRecasts;
    const interrupted = this.#timeline.pending(slot);
    const finishingDash = !!r.dash && rule.kind === 'pulse' && rule.recastDuringDash;
    const landing = skill === 2 && !!r.heroView.escapeTicks;
    // Capture the player's aim before a blink, recoil or road constraint moves the caster.
    const facing = raidAimFacing(preview);
    const firstCue = this.#timeline.actions.length;
    const previousDash = r.dash;
    const override = hero.cast(c, resolved, rule);
    const cooldown =
      override === undefined ? c.skillCooldown(skill) : raidReducedCooldown(override, r.modifiers);
    if (interrupted) {
      // Some follow-ups read the current facing before replacing the previous motion.
      this.#timeline.cancelSuperseded(slot, interrupted, this.tick);
    }
    this.#timeline.faceFrom(firstCue, facing);
    if (facing !== undefined && r.dash && r.dash !== previousDash) r.dash.facing = facing;
    if (spendRage && !this.#training) r.rage = 0;
    hero.events.onCast?.(c, skill);
    r.basic = Math.max(r.basic, skillRecoveryTicks(r.hero, skill, this.tickRate));
    if (!finishingDash && !landing) startSkillCooldown(r, skill, cooldown);
    return true;
  }
  #impact(
    r: Runner,
    skill: Skill,
    event: Exclude<AreaAttack['on'], 'cast'>,
    center: RaidPoint = r,
    target?: RaidTarget,
  ) {
    triggerAttack(
      this.#contexts[r.slot]!,
      skill,
      raidSkill(r.hero, skill, this.rulesVersion).attack,
      event,
      center,
      target,
    );
  }
  #finishDash(r: Runner) {
    const dash = r.dash!;
    r.dash = null;
    const center = { x: r.x, z: r.z };
    if (dash.landingCueId !== undefined) {
      const cue = this.#timeline.actions.find((action) => action.id === dash.landingCueId);
      if (cue) {
        cue.motionImpact = { point: center, tick: this.tick, height: raidRunnerHeight(r) };
        const area = attackArea(raidSkill(r.hero, dash.skill, this.rulesVersion).attack);
        if (area) cue.footprint = { radius: areaRadius(area, this.#contexts[r.slot]!) };
      }
    }
    const firstCue = this.#timeline.actions.length;
    this.#heroes[r.slot]!.events.onDashEnd?.(this.#contexts[r.slot]!, center, dash.target);
    this.#timeline.faceFrom(firstCue, dash.facing ?? raidPointFacing(dash.from, dash.to));
    this.#impact(r, dash.skill, 'dashEnd', center, dash.target);
  }
  #recordLanding(r: Runner, skill: Skill, point: RaidPoint, facing?: number) {
    const cue = this.#timeline.record(this.#contexts[r.slot]!, skill, point, 'ground', { facing });
    cue.motionImpact = { point: cue.to, tick: this.tick, height: 0 };
    return cue.to;
  }
  #basicTarget(r: Runner, target: RaidDamageTarget, aimYaw?: number) {
    if (target === 'wagon') {
      if (!raidHasWagon(this)) return;
      const point = wagonTarget.sectorContact(r, this.tick, RAID_BASIC_HALF_ANGLE);
      return point ? this.#visibleWagonSide(r, point) : undefined;
    }
    const point = this.#visibleTarget(r, target);
    if (this.#terrain && point) {
      const yaw = raidPointFacing(r, point);
      return aimYaw === undefined || yaw === undefined || Math.cos(yaw - aimYaw) >= Math.SQRT1_2
        ? point
        : undefined;
    }
    return point && inBasicAttackArc(r, point) ? point : undefined;
  }
  #autoAttack(r: Runner, aimYaw?: number) {
    const stats = r.stats;
    let nearest = raidBasicReach(r, this.tick);
    let target: RaidDamageTarget | undefined;
    let point: RaidPoint | undefined;
    const constructs = r.taunt
      ? []
      : this.#damageableDeployables(r.team).map((item) => item.targetId);
    const candidates = r.taunt
      ? [r.taunt.from]
      : constructs.length
        ? [...this.#targetSlots, ...constructs]
        : this.#targetSlots;
    for (const candidate of candidates) {
      const position = this.#basicTarget(r, candidate, aimYaw);
      if (!position) continue;
      const metres = distance(r, position);
      if (metres <= nearest) {
        nearest = metres;
        target = candidate;
        point = position;
      }
    }
    if (target === undefined || !point) return;
    const attack = this.#heroes[r.slot]!.events.onBasicAttack?.(this.#contexts[r.slot]!);
    r.basic = attack?.cooldown ?? stats.cooldown;
    const basicSpeed =
      raidTicksAtRate(raidHeroDefinition(r.hero).stats.cooldown, this.tickRate) / r.basic;
    const cue = this.#timeline.record(
      this.#contexts[r.slot]!,
      'basic',
      point,
      undefined,
      basicSpeed === 1 ? undefined : { basicSpeed },
    );
    const contact =
      r.hero === 'hammer' || r.hero === 'kaiken'
        ? Math.ceil(attackFrameTicks(attackTiming[r.hero].basic, this.tickRate) / basicSpeed)
        : 0;
    this.#timeline.scheduleRelease(cue, this.tick, contact, () => {
      if (contact) {
        const at = this.#basicTarget(r, target, aimYaw);
        if (!at || distance(r, at) > raidBasicReach(r, this.tick) || r.blindUntil > this.tick)
          return;
      }
      this.#strike(r, target, attack?.amount ?? stats.basicAttack);
    });
  }
  #advanceRunnerMovement(previous: CombatSample) {
    for (const r of this.#runners) {
      advanceSkillCooldowns(r);
      advanceRaidDisplacement(r);
      if (r.respawn) {
        if (--r.respawn === 0) {
          r.hp = r.stats.hp;
          r[RAID_JUMP_BEHAVIOR]?.reset?.(r);
          const spawn = raidSpawn(r.slot, true);
          r.x = spawn.x;
          r.z = spawn.z;
          if (previous) previous[r.slot] = { x: r.x, z: r.z, height: 0 };
          this.#heroes[r.slot]!.events.onRespawn?.(this.#contexts[r.slot]!);
          r.shield = 0;
          r.respawnInvulnerableUntil = this.tick + raidRespawnProtectionTicks(this.tickRate);
        }
        continue;
      }
      if (actionLocked(r)) {
        interruptRaidTravel(r, !!r.stunned);
        this.#timeline.cancelRelease(r.slot, this.tick);
      }
      if (r.spinTicks && this.#contexts[r.slot]!.controlImmune()) r.slows.length = 0;
      const next = raidRunnerPositionAfter(r, 1, this.#terrain);
      r.appliedBrake = raidBrakeAfter(r, 1);
      r.x = next.x;
      r.z = next.z;
      if (r.leap) r.leap = { ...r.leap, elapsed: r.leap.elapsed + 1 };
      advanceSilenceAndSlows(r);
      if (r.hasteTicks) r.hasteTicks--;
      advanceRaidAir(r);
      if (r.shield) r.shield--;
      if (r.barrier && r.barrier.until <= this.tick) r.barrier = null;
      if (r.taunt && (r.taunt.until <= this.tick || this.#runners[r.taunt.from]!.respawn))
        r.taunt = null;
      this.#heroes[r.slot]!.events.onTimersAdvanced?.(this.#contexts[r.slot]!);
      if (r.basic) r.basic--;
    }
  }
  #advanceRunnerActions(previous: CombatSample, guidedSlot?: number, aimYaw?: number) {
    // Everyone moves before checking range so runner ordering cannot change who gets a hit.
    for (const r of this.#runners) {
      if (r.dash) {
        const dash = r.dash;
        if (dash.struck && previous) {
          const attack = raidSkill(r.hero, dash.skill, this.rulesVersion).attack;
          if (attack.kind === 'dashPath')
            strikeAlongDash(
              this.#contexts[r.slot]!,
              dash.skill,
              attack,
              dash.struck,
              previous,
              this.#targetSlots,
              raidHasWagon(this) ? wagonTarget : undefined,
            );
        }
        if (++dash.elapsed === dash.ticks) this.#finishDash(r);
      } else if (r.leap?.elapsed === raidLeapTicks(this.tickRate)) {
        const { skill, from, to } = r.leap;
        r.leap = null;
        const center = this.#recordLanding(r, skill, r, raidPointFacing(from, to));
        this.#impact(r, skill, 'land', center);
      } else if (
        !r.trainingDummy &&
        (guidedSlot === undefined || r.slot === guidedSlot) &&
        !r.respawn &&
        !r.leap &&
        !r.basic &&
        r.blindUntil <= this.tick &&
        !actionLocked(r) &&
        !r.spinTicks &&
        !this.#timeline.pending(r.slot)
      )
        this.#autoAttack(r, aimYaw);
      if (r.launchDuration && --r.jumping === 0) r.launchDuration = 0;
      advanceStunAndStagger(r);
      if (r.staggerGuard) r.staggerGuard--;
      if (r.spin) {
        const spin = r.spin;
        if (--spin.remaining % spin.interval === 0) this.#impact(r, spin.skill, 'spinPulse');
        if (!spin.remaining) r.spin = null;
      }
    }
  }
  #advanceBeforeContacts(guided: boolean) {
    for (const r of this.#runners) {
      const events = this.#heroes[r.slot]!.events;
      const combat = this.#contexts[r.slot]!;
      if (!r.respawn) events.onBeforeHits?.(combat);
      events.advanceProjectiles?.(combat);
    }
    if (raidHasWagon(this) && !guided)
      this.#boss.step(this.tick, this.runners, raidRunnerHeight, this.#bossHit);
  }
  #advanceProjectiles(previous: CombatSample) {
    if (previous && this.projectiles.length)
      this.#projectiles.step(
        (slot) => this.#runners[slot]!.team,
        this.tick,
        (slot, target, skill, hit) => {
          const c = this.#contexts[slot]!;
          if (
            isDeploymentTarget(target) ||
            !this.#heroes[slot]!.events.onProjectileContact?.(c, target, skill)
          )
            c.strike(target, hit, skill);
        },
        raidProjectileTargets(
          this.runners,
          previous,
          raidRunnerHeight,
          this.#damageableDeployables(),
          raidHasWagon(this) ? wagonTarget : undefined,
        ),
      );
  }
  #advanceHomingShots() {
    this.#homingShots.step(
      this.tick,
      (shot, tick) => raidHomingAimPoint(shot, this.runners, tick, 0),
      (shot, point, attack) => {
        const combat = this.#contexts[shot.caster]!;
        combat.strike(shot.target, attack.hit, shot.skill, true, point);
        const splash = attack.splash;
        if (splash)
          for (const id of areaTargets(combat, splash.area, point, areaRadius(splash.area, combat)))
            if (id !== shot.target) combat.strike(id, splash.hit, shot.skill);
      },
    );
  }
  #recordTrainingDamage() {
    if (this.#training) {
      for (const change of this.healthChanges) {
        if (
          change.tick !== this.tick ||
          change.target !== this.#training.dummySlot ||
          change.amount >= 0
        )
          continue;
        this.#training.lastDamage = -change.amount;
        this.#training.totalDamage -= change.amount;
      }
    }
  }
  #prepareCombatTick(): CombatSample {
    this.#projectiles.beginTick();
    const previous =
      this.projectiles.length || this.runners.some((r) => r.dash?.struck)
        ? this.runners.map((r) => ({ x: r.x, z: r.z, height: raidRunnerHeight(r) }))
        : null;
    this.#timeline.prune(this.tick);
    return previous;
  }
  #finishCombatTick() {
    for (const r of this.#runners) {
      if (r.respawn || actionLocked(r)) this.#timeline.cancelRelease(r.slot, this.tick);
      // The first rendered pose after a hit already belongs to the interrupted motion.
      if (r.stunned) this.#interruptStunnedCast(r);
      if (actionLocked(r)) interruptRaidTravel(r, !!r.stunned);
      // A remembered target belongs to this life, even if the same slot later respawns.
      if (r.respawn || (typeof r.lastStrike === 'number' && this.#runners[r.lastStrike]!.respawn))
        r.lastStrike = null;
      if (r.respawn || (r.lastWard !== null && this.#runners[r.lastWard]!.respawn))
        r.lastWard = null;
      const events = this.#heroes[r.slot]!.events;
      events.deployment?.expire(this.tick);
      events.onTickEnd?.(this.#contexts[r.slot]!);
    }
  }
  step(guidedSlot?: number, aimYaw?: number) {
    if (this.result) return;
    this.#combatTick.step({ guidedSlot, aimYaw });
    for (const team of [0, 1] as const) {
      const call = this.#calls[team];
      if (
        call &&
        (call.until <= this.tick ||
          ('target' in call &&
            typeof call.target === 'number' &&
            this.#runners[call.target]!.respawn))
      )
        this.#calls[team] = null;
    }
    if (!this.#training) this.#contest.settle(this.tick);
  }
}
