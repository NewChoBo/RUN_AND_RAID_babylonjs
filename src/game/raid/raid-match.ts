import { normalizeRaidRageLoadout } from '../../content/raid/balance/rage.ts';
import {
  draftModifiers,
  draftSkinOption,
  isSkillRanks,
  type RaidBattleLoadout,
  type SkillRanks,
} from '../../content/raid/draft/draft-loadout.ts';
import { isGearPage } from '../../content/raid/draft/equipment.ts';
import { raidAttackEffect } from '../../content/raid/balance/attack-effects.ts';
import { RAID_TUTORIAL_DUEL } from '../../content/raid/battle/tutorial-duel.ts';
import {
  attackTiming,
  projectileReleaseTicks,
  skillRecoveryTicks,
} from '../../content/raid/balance/attack-timing.ts';
import { actionLocked, activeSlow, advanceSlows, stun } from './combat/raid-control.ts';
import {
  RAID_CAST_TIMING_VERSION,
  RAID_LANDING_IMPACT_VERSION,
  RAID_LOADOUT_VERSION,
  RAID_REVERSE_MOVEMENT_VERSION,
  RAID_RULES_VERSION,
} from './raid-version.ts';
import { advanceRaidAir, JET_CAPACITY, startRaidJump } from './movement/air-movement.ts';
import { isRaidMovementInput, raidMovementInput } from './movement/raid-movement-input.ts';
import { triggerAttack } from './skills/skill-execution.ts';
import { measureSkill } from './skills/skill-range.ts';
import { strikeAlongDash } from './skills/dash-path.ts';
import { areaRadius, areaTargets } from './skills/attack-area.ts';
import { attackArea, type HitRule, type AreaAttack } from './skills/attack-rule.ts';
import { RaidProjectiles, type RaidDirection } from './combat/projectiles/raid-projectiles.ts';
import { RaidHomingShots } from './combat/projectiles/raid-homing-shots.ts';
import { RaidFields } from './combat/active-fields.ts';
import { advanceRaidDisplacement } from './combat/displacement.ts';
import { RaidHitResolution } from './combat/hit-resolution.ts';
export { raidBossBonusPercent } from './combat/hit-resolution.ts';
import { RaidBoss } from './arena/raid-boss.ts';
import {
  inBasicAttackArc,
  inRaidSight,
  raidAimPullback,
  RAID_BASIC_HALF_ANGLE,
  visibleWagonSide,
} from './movement/raid-sight.ts';
import { WAGON_BODY, wagonCenter, wagonContact, wagonSectorContact } from './arena/wagon.ts';
import {
  raidActiveAction,
  raidAimFacing,
  raidFacing,
  raidMovementFacing,
  raidPointFacing,
} from './movement/raid-facing.ts';
import {
  HEROES,
  heroCatalog,
  raidBattleStats,
  raidBasicReach,
  raidRunnerAimKind,
  raidReducedCooldown,
  canUseRaidSkill,
  raidSkill,
  raidSkillCooldown,
} from './heroes/hero-catalog.ts';
import type { RaidHero } from './heroes/hero-id.ts';
import type { HeroCombat, HeroStats, HeroView, RaidHeroRuntime } from './heroes/hero-definition.ts';
import { castInput, resolveSkill, type TargetRead } from './skills/skill-targeting.ts';
import { LastAim } from './skills/last-aim.ts';
import {
  RAID_HZ,
  RAID_LEAP_TICKS,
  RAID_PING_VISIBLE_TICKS,
  RAID_RESPAWN_INVULNERABILITY_TICKS,
  RAID_RUN_LIMIT_X,
  RAID_SKILL_RANGE,
  RAID_TARGETS,
  ROUND_TICKS,
  WAGON_HP,
  distance,
} from './raid-rules.ts';
import {
  RAID_FRONT_Z,
  raidBrakeAfter,
  interruptRaidTravel,
  limitRaidPlacement,
  planRaidDash,
  raidGroundPointAfter,
  raidRunnerHeight,
  raidRunnerPositionAfter,
} from './movement/runner-motion.ts';
import { enemySlots, raidHasWagon, raidRespawnProtected, type RaidPing } from './raid-view.ts';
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
  RAID_SKILL_RANGE,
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
const emptyView: HeroView = Object.freeze({});
type MatchAction = Omit<
  RaidAction,
  'facing' | 'cancelledAt' | 'releaseTick' | 'impactOrigin' | 'motionImpact' | 'footprint'
> & {
  facing?: number;
  cancelledAt?: number;
  releaseTick?: number;
  impactOrigin?: RaidPoint;
  motionImpact?: RaidAction['motionImpact'];
  footprint?: RaidAction['footprint'];
};
export const standardAspect = 16 / 9;
export function inRaidCastRange(caster: RaidPoint, point: RaidPoint, skill: Skill) {
  return distance(caster, point) <= (skill === 2 ? RAID_SKILL_RANGE.field : RAID_SKILL_RANGE.shot);
}
const spawnX = [-1.6, -3.3, 1.6, 3.3];
function battleLoadout(
  hero: RaidHero,
  selected: RaidBattleLoadout | undefined,
  version: number,
): RaidBattleLoadout {
  if (!selected || version < RAID_LOADOUT_VERSION) return normalizeRaidRageLoadout(hero, selected);
  const ranks: SkillRanks | undefined = isSkillRanks(selected.ranks)
    ? [...selected.ranks]
    : undefined;
  const skin = draftSkinOption(hero, selected.skinOption);
  const gear = isGearPage(selected.gear) ? selected.gear : undefined;
  return {
    ...normalizeRaidRageLoadout(hero, {
      ...selected,
      ...(ranks && { counterRank: ranks[1], iceShieldRank: ranks[2] }),
      ...(skin && { swiftRageBonus: skin.effect === 'rage' }),
    }),
    ...(ranks && { ranks }),
    ...(gear && gear !== 'empty' && { gear }),
    ...(skin && { skinOption: skin.art }),
  };
}
const makeRunner = (
  hero: RaidHero,
  slot: number,
  view: () => HeroView,
  rageLoadout: RaidBattleLoadout,
  statOverrides?: Partial<HeroStats>,
): Runner => {
  const modifiers = draftModifiers(hero, rageLoadout);
  const stats = { ...raidBattleStats(hero, modifiers), ...statOverrides };
  return {
    spin: null,
    get spinTicks() {
      return this.spin?.remaining ?? 0;
    },
    dash: null,
    get heroView() {
      return view();
    },
    hero,
    slot,
    team: slot < 2 ? 0 : 1,
    x: spawnX[slot]!,
    z: slot % 2 === 0 ? 0 : -2,
    hp: stats.hp,
    rage: 0,
    rageLoadout,
    modifiers,
    stats,
    lastStrike: null,
    lastWard: null,
    side: 0,
    brake: 0,
    retreat: false,
    walkBackward: false,
    appliedBrake: 0,
    jumping: 0,
    air: null,
    jetFuel: hero === 'hof' ? JET_CAPACITY : undefined,
    leap: null,
    respawn: 0,
    respawnInvulnerableUntil: 0,
    basic: 0,
    cooldowns: [0, 0, 0, 0],
    shield: 0,
    barrier: null,
    taunt: null,
    silenced: 0,
    slows: [],
    get slowed() {
      return activeSlow(this)?.ticks ?? 0;
    },
    stunned: 0,
    castInterruptions: 0,
    launchDuration: 0,
    staggered: 0,
    staggerGuard: 0,
    hasteTicks: 0,
    blindUntil: 0,
    controlGuardUntil: 0,
    cooldownDurations: [0, 0, 0, 0],
    kills: 0,
    wagonDamage: 0,
    deaths: 0,
    assists: 0,
  };
};

/** The authority advances exactly one tick per step. All damage in a tick resolves together. */
export class RaidMatch implements RaidView {
  #training?: RaidTraining;
  #guidedDuel = false;
  get training(): RaidView['training'] {
    return this.#training;
  }
  static trainingGround(hero: RaidHero, playerAspect?: () => number, tutorial = false) {
    // Rend has equal physical and magical defense and no passive response to an incoming hit.
    const match = new RaidMatch([hero, 'rend'], playerAspect);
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
      ...(tutorial && { tutorial: true }),
    };
    return match;
  }
  static tutorialDuel(playerAspect?: () => number, guided = true) {
    const { opponent, opponentSlot, opponentStats } = RAID_TUTORIAL_DUEL;
    const match = new RaidMatch(['hammer', opponent], playerAspect, [], undefined, {
      [opponentSlot]: opponentStats,
    });
    Object.assign(match.#runners[0]!, { x: 0, z: RAID_FRONT_Z - (guided ? 7 : 3) });
    Object.assign(match.#runners[opponentSlot]!, { x: 0.65, z: RAID_FRONT_Z, team: 1 });
    match.#training = { dummySlot: null, lastDamage: 0, totalDamage: 0, tutorial: true };
    match.#guidedDuel = guided;
    return match;
  }
  placeTutorialDummy(slot: number) {
    if (!this.#training?.tutorial || this.#training.dummySlot === null) return;
    const player = this.#runners[slot]!;
    const dummy = this.#runners[this.#training.dummySlot]!;
    const offset = player.x > RAID_RUN_LIMIT_X - 1 ? -0.8 : 0.8;
    dummy.x = player.x + offset;
  }
  startTutorialFight() {
    this.#guidedDuel = false;
  }
  readonly rulesVersion: number;
  readonly #runners: Runner[];
  readonly #heroes: RaidHeroRuntime[];
  readonly #contexts: (HeroCombat & TargetRead)[];
  readonly #lastAim: LastAim[];

  readonly #playerAspect: () => number;

  #lastLeader: Team | null = null;
  #leadChanges = 0;
  #tick = 0;
  readonly #calls: Array<RaidView['calls'][number]> = [null, null];
  get calls(): RaidView['calls'] {
    return this.#calls;
  }
  #result: RaidView['result'] = null;
  readonly #boss: RaidBoss;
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
  readonly #homingShots = new RaidHomingShots();
  readonly #charging = new Map<
    number,
    {
      cue: MatchAction;
      afterHits: boolean;
      release: () => void;
    }
  >();
  get projectiles() {
    return this.#projectiles.active;
  }
  get homingShots() {
    return this.#homingShots.shots;
  }
  get endedProjectiles() {
    return this.#projectiles.ended;
  }
  #sequence = 0;
  #actions: MatchAction[] = [];
  readonly #fields = new RaidFields();
  get actions(): readonly RaidAction[] {
    return this.#actions;
  }
  constructor(
    hero: RaidHero | readonly RaidHero[] = 'hammer',
    playerAspect: () => number = () => standardAspect,
    loadouts: readonly RaidBattleLoadout[] = [],
    rulesVersion: number = RAID_RULES_VERSION,
    statOverrides?: Readonly<Partial<Record<number, Partial<HeroStats>>>>,
  ) {
    this.rulesVersion = rulesVersion;
    this.#boss = new RaidBoss(rulesVersion);
    const heroes =
      typeof hero === 'string'
        ? [
            hero,
            ...(['hammer', 'abyss', 'longshot', 'jade'] as const)
              .filter((id) => id !== hero)
              .slice(0, 3),
          ]
        : hero;
    this.#heroes = heroes.map((id) => heroCatalog[id].create());
    this.#runners = heroes.map((id, slot) =>
      makeRunner(
        id,
        slot,
        () => this.#heroes[slot]!.events.view ?? emptyView,
        battleLoadout(id, loadouts[slot], rulesVersion),
        statOverrides?.[slot],
      ),
    );
    this.#contexts = this.#runners.map((r) => this.#combat(r));
    this.#lastAim = heroes.map(() => new LastAim());
    this.#hits = new RaidHitResolution(
      this.#contexts,
      (slot) => this.#heroes[slot]!.events,
      (slot) => {
        this.#homingShots.loseTarget(slot);
        this.#lastAim[slot] = new LastAim();
        for (const aim of this.#lastAim) aim.forgetTarget(slot);
        const events = this.#heroes[slot]!.events;
        if (events.onKnockout) return events.onKnockout(this.#contexts[slot]!);
        this.#heroes[slot] = heroCatalog[this.#runners[slot]!.hero].create();
      },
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
    return this.#hits.damage;
  }
  get healthChanges() {
    return this.#hits.healthChanges;
  }
  get healingFlights() {
    return this.#hits.healingFlights;
  }
  get leadChanges() {
    return this.#leadChanges;
  }
  get tick() {
    return this.#tick;
  }
  get result() {
    return this.#result;
  }
  get hazard(): RaidView['hazard'] {
    return this.#boss.counter;
  }
  #active(slot: number) {
    const r = this.#runners[slot];
    return r && !r.trainingDummy && !r.respawn && !this.#result ? r : undefined;
  }
  move(slot: number, side: number, brake: number, retreat = false) {
    const r = this.#active(slot);
    if (!r || !isRaidMovementInput({ side, brake, retreat })) return false;
    const input = raidMovementInput(
      side,
      brake,
      retreat && this.rulesVersion >= RAID_REVERSE_MOVEMENT_VERSION,
    );
    r.side = input.side;
    r.brake = input.brake;
    r.retreat = input.retreat === true;
    r.walkBackward = this.rulesVersion === RAID_REVERSE_MOVEMENT_VERSION && r.retreat;
    return true;
  }
  jump(slot: number, held?: boolean) {
    const r = this.#active(slot);
    if (!r) return false;
    if (held === false) {
      if (r.jetFuel === undefined) return false;
      if (r.air) r.air.thrust = false;
      return true;
    }
    return startRaidJump(r, held === true);
  }
  #position(r: Runner, target: RaidTarget, from: RaidPoint = r): RaidPoint | Runner | undefined {
    if (target === 'wagon') return raidHasWagon(this) ? wagonContact(from, this.tick) : undefined;
    const other = this.#runners[target];
    return other && other.team !== r.team && !other.respawn ? other : undefined;
  }
  #visibleTarget(r: Runner, target: RaidTarget, pullback = 0) {
    const point = this.#position(r, target);
    if (!point) return;
    if (target === 'wagon') return this.#visibleWagonSide(r, point, pullback);
    if ('heroView' in point && (point.heroView.concealedUntil ?? 0) > this.tick) return;
    const height = 'jumping' in point ? 1 + raidRunnerHeight(point) : 2;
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
    const kind = raidSkill(r.hero, skill).kind;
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
      heroCatalog[caster.hero].skills.some(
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
    return !!r && !this.#result && !!this.#visibleTarget(r, target);
  }
  #areaTargets(r: Runner, center: RaidPoint, radius: number) {
    return RAID_TARGETS.filter((id) => {
      const point = this.#position(r, id, center);
      return point && distance(center, point) <= radius;
    });
  }
  #inHealingArea(caster: Runner, ally: Runner, center: RaidPoint, radius: number) {
    return !ally.respawn && ally.team === caster.team && distance(ally, center) <= radius;
  }
  #combat(r: Runner): HeroCombat & TargetRead {
    return {
      rulesVersion: this.rulesVersion,
      self: r,
      stats: r.stats,
      skillCooldown: (skill) =>
        raidReducedCooldown(raidSkillCooldown(r.hero, skill, r.rageLoadout), r.modifiers),
      tick: () => this.tick,
      position: (id, from) => this.#position(r, id, from),
      ally: (id) => {
        const ally = this.#runners[id];
        return ally?.team === r.team && !ally.respawn ? ally : undefined;
      },
      enemies: (p, radius) => this.#areaTargets(r, p, radius),
      allies: (p, radius) =>
        this.#runners
          .filter((ally) => this.#inHealingArea(r, ally, p, radius))
          .map((ally) => ally.slot),
      controlImmune: () =>
        raidRespawnProtected(r, this.tick) ||
        r.controlGuardUntil > this.tick ||
        !!this.#heroes[r.slot]!.events.resistsControl?.(r),
      height: raidRunnerHeight,
      targetPoint: (id, from = r) => {
        if (id !== 'wagon') return this.#runners[id] ?? null;
        if (!raidHasWagon(this)) return null;
        const nearest = wagonContact(from, this.tick);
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
          : raidFacing(this.#runners[target]!, raidActiveAction(this.#actions, target, this.tick)),
      record: (skill, p, phase, detail) => this.#record(r, skill, p, phase, detail),
      haste: (id, ticks) => {
        this.#runners[id]!.hasteTicks = ticks;
      },
      strike: (id, hit, skill, designated, contact) => {
        this.#strike(r, id, r.stats.power * hit.powerScale, skill, designated, hit, contact);
      },
      placeField: (skill, point, radius, pulse) =>
        this.#fields.place(r.slot, skill, this.tick, point, radius, pulse),
      dash: (skill, to, ticks, target) => this.#startDash(r, skill, to, ticks, target),
      blink: (skill, point, aim) => {
        const cue = this.#record(r, skill, aim);
        const to = limitRaidPlacement(point);
        r.displacement = undefined;
        r.x = to.x;
        r.z = to.z;
        cue.motionImpact = { point: to, tick: this.tick, height: raidRunnerHeight(r) };
      },
      recordLanding: (skill) => this.#recordLanding(r, skill, r),
      finishDash: () => this.#finishDash(r),
      counter: (skill) => this.#impact(r, skill, 'counter'),
      fire: (skill, direction, attack) => {
        const profile = attack.flight;
        const cue = this.#record(r, skill, {
          x: r.x + direction.dx * profile.reach,
          z: r.z + direction.dz * profile.reach,
        });
        const release = () => this.#projectiles.launch(r, skill, direction, attack, RAID_HZ);
        this.#scheduleRelease(
          cue,
          attack.windupTicks ?? projectileReleaseTicks(r.hero, skill, this.rulesVersion),
          release,
          true,
        );
      },
      fireAt: (skill, target, point, attack) => {
        const cue = this.#record(r, skill, point);
        this.#scheduleRelease(
          cue,
          attack.windupTicks ?? projectileReleaseTicks(r.hero, skill, this.rulesVersion),
          () => {
            if (this.#position(r, target))
              this.#homingShots.launch(this.#contexts[r.slot]!, target, skill, attack);
            else cue.cancelledAt = this.tick;
          },
          true,
        );
      },
      strikeArea: (cast, attack) => {
        const c = this.#contexts[r.slot]!;
        if (
          this.rulesVersion >= RAID_CAST_TIMING_VERSION &&
          r.hero === 'hammer' &&
          cast.skill === 0
        ) {
          const cue = this.#actions.at(-1)!;
          this.#scheduleRelease(cue, attackTiming.hammer.slamContact, () => {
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
        this.#runners[id]!.barrier = { amount, capacity: amount, until: this.tick + ticks };
      },
      guardControl: (id, ticks) => {
        const ally = this.#runners[id]!;
        ally.controlGuardUntil = Math.max(ally.controlGuardUntil, this.tick + ticks);
      },
    };
  }
  skillRange(slot: number, skill: Skill) {
    const combat = this.#contexts[slot]!;
    return measureSkill(raidSkill(combat.self.hero, skill), combat, skill);
  }
  previewSkill(slot: number, skill: Skill, ground: RaidPoint | null, target?: RaidTarget): RaidAim {
    const c = this.#contexts[slot]!;
    return resolveSkill(
      c,
      raidSkill(c.self.hero, skill),
      skill,
      !!this.#active(slot) && canUseRaidSkill(c.self, skill),
      ground,
      target,
    ).preview;
  }
  callTarget(slot: number, intent: RaidTarget | RaidPing) {
    const r = this.#runners[slot];
    if (!r || this.#result || this.#training) return false;
    const until = this.tick + RAID_PING_VISIBLE_TICKS;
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
    if (!c || raidRunnerAimKind(c.self, skill, this.rulesVersion) === 'pulse') return undefined;
    return this.#lastAim[slot]!.input(
      c,
      raidSkill(c.self.hero, skill),
      this.skillRange(slot, skill).range,
    );
  }
  previewRepeat(slot: number, skill: Skill) {
    const aim = this.#repeatInput(slot, skill);
    if (aim === undefined) return null;
    const r = this.#runners[slot]!;
    const input = castInput(raidSkill(r.hero, skill), r, aim, this.rulesVersion)!;
    return this.previewSkill(slot, skill, input.point, input.target);
  }
  repeatCast(slot: number, skill: Skill) {
    const aim = this.#repeatInput(slot, skill);
    return aim !== undefined && this.cast(slot, skill, aim);
  }
  #strike(
    r: Runner,
    target: RaidTarget,
    amount: number,
    skill?: Skill,
    designated = false,
    rule?: HitRule,
    contact?: RaidPoint,
  ) {
    const point = this.#position(r, target);
    if (!point) return;
    this.#hits.enqueue({ from: r.slot, target, amount, skill, designated, rule, contact });
  }
  #record(
    r: Runner,
    skill: RaidAction['skill'],
    point: RaidPoint,
    phase?: RaidAction['phase'],
    detail?: Pick<RaidAction, 'lines' | 'comboStep' | 'basicSpeed' | 'facing' | 'motionImpact'>,
  ) {
    const target = this.#runners.find((other) => other === point);
    const rule = skill === 'basic' ? undefined : raidSkill(r.hero, skill);
    const attack = rule?.attack;
    const area =
      attack && phase !== 'dash' && !(attack.kind === 'area' && attack.on === 'counter')
        ? attackArea(attack)
        : undefined;
    const action: MatchAction = {
      id: ++this.#sequence,
      tick: this.#tick,
      slot: r.slot,
      hero: r.hero,
      skill,
      visual: raidAttackEffect(r.hero, skill, {
        stage: 'cast',
        allied: (rule?.kind === 'ward' || rule?.kind === 'target') && target?.team === r.team,
        shieldMode: r.heroView.shieldMode,
      }).visual,
      phase,
      fieldTicks:
        attack?.kind === 'field' && attack.pulse
          ? attack.pulse.intervalTicks * attack.pulse.count
          : undefined,
      ...detail,
      from: { x: r.x, z: r.z },
      footprint: area
        ? {
            radius: areaRadius(area, this.#contexts[r.slot]!),
            halfAngle: area.kind === 'sector' ? area.halfAngle : undefined,
          }
        : undefined,
      fromY: 1 + raidRunnerHeight(r),
      to: { x: point.x, z: point.z },
      toY:
        phase === 'ground' || phase === 'spin' ? 0.08 : target ? 1 + raidRunnerHeight(target) : 1.9,
    };
    this.#actions.push(action);
    return action;
  }
  #faceNewActions(first: number, facing: number | undefined) {
    if (facing === undefined) return;
    for (let i = first; i < this.#actions.length; i++) this.#actions[i]!.facing = facing;
  }
  #cancelCharge(slot: number) {
    const shot = this.#charging.get(slot);
    if (shot) {
      shot.cue.cancelledAt = this.tick;
      this.#charging.delete(slot);
    }
  }
  #scheduleRelease(cue: MatchAction, ticks: number, release: () => void, afterHits = false) {
    if (!ticks) {
      release();
      return;
    }
    cue.releaseTick = this.tick + ticks;
    this.#charging.set(cue.slot, { cue, release, afterHits });
  }
  #releaseCasts(afterHits: boolean) {
    for (const [slot, pending] of this.#charging) {
      if (pending.afterHits !== afterHits) continue;
      const caster = this.#runners[slot]!;
      if (caster.respawn || actionLocked(caster)) this.#cancelCharge(slot);
      else if (pending.cue.releaseTick! <= this.tick) {
        this.#charging.delete(slot);
        pending.release();
      }
    }
  }
  #interruptStunnedCast(r: Runner) {
    const cast = this.#heroes[r.slot]!.events.interruptCast?.(this.#contexts[r.slot]!);
    const travel = (r.dash ?? r.leap)?.skill;
    for (const skill of [cast, travel]) {
      if (skill === undefined) continue;
      for (let i = this.#actions.length - 1; i >= 0; i--) {
        const cue = this.#actions[i]!;
        if (cue.slot !== r.slot || cue.skill !== skill) continue;
        cue.cancelledAt = this.tick;
        break;
      }
    }
  }
  #startDash(r: Runner, skill: Skill, point: RaidPoint, ticks: number, target?: RaidTarget) {
    // A contact can be a live runner. Keep the endpoint in the road frame at release.
    const desired = { x: point.x, z: point.z };
    const rule = raidSkill(r.hero, skill);
    const { to, aerialVolley, aerialRoadAnchored, formationTarget } = planRaidDash(
      r,
      desired,
      ticks,
      {
        aerialVolley: 'travelTicks' in rule ? rule.aerialVolley : undefined,
        travelFrame: 'travelFrame' in rule ? rule.travelFrame : undefined,
      },
    );
    const takeoffHeight = aerialVolley ? raidRunnerHeight(r) : undefined;
    if (aerialVolley) {
      r.jumping = 0;
      r.air = null;
    }
    const facing = raidPointFacing(r, desired);
    const cue = this.#record(r, skill, to, 'dash', { facing });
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
      target,
      struck,
      aerialVolley,
      aerialRoadAnchored,
      takeoffHeight,
      landingCueId: cue.motionImpact === 'pending' ? cue.id : undefined,
    };
  }
  cast(slot: number, skill: Skill, aim?: RaidPoint | RaidTarget | RaidDirection) {
    const r = this.#active(slot);
    if (!r || ![0, 1, 2, 3].includes(skill) || !canUseRaidSkill(r, skill)) return false;
    const rule = raidSkill(r.hero, skill);
    const input = castInput(rule, r, aim, this.rulesVersion);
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
    const interrupted = this.#charging.get(slot);
    const finishingDash = !!r.dash && rule.kind === 'pulse' && rule.recastDuringDash;
    const landing = skill === 2 && !!r.heroView.escapeTicks;
    // Capture the player's aim before a blink, recoil or road constraint moves the caster.
    const facing = raidAimFacing(preview);
    const firstCue = this.#actions.length;
    const previousDash = r.dash;
    const override = hero.cast(c, resolved);
    const cooldown =
      override === undefined ? c.skillCooldown(skill) : raidReducedCooldown(override, r.modifiers);
    if (interrupted) {
      // Some follow-ups read the current facing before replacing the previous motion.
      interrupted.cue.cancelledAt = this.tick;
      if (this.#charging.get(slot) === interrupted) this.#charging.delete(slot);
    }
    this.#faceNewActions(firstCue, facing);
    if (facing !== undefined && r.dash && r.dash !== previousDash) r.dash.facing = facing;
    if (spendRage && this.#training?.dummySlot == null) r.rage = 0;
    hero.events.onCast?.(c, skill);
    if (this.rulesVersion >= RAID_CAST_TIMING_VERSION)
      r.basic = Math.max(r.basic, skillRecoveryTicks(r.hero, skill));
    if (!finishingDash && !landing) r.cooldownDurations[skill] = r.cooldowns[skill] = cooldown;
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
      raidSkill(r.hero, skill).attack,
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
      const cue = this.#actions.find((action) => action.id === dash.landingCueId);
      if (cue) {
        cue.motionImpact = { point: center, tick: this.tick, height: raidRunnerHeight(r) };
        const area = attackArea(raidSkill(r.hero, dash.skill).attack);
        if (area) cue.footprint = { radius: areaRadius(area, this.#contexts[r.slot]!) };
      }
    }
    const firstCue = this.#actions.length;
    this.#heroes[r.slot]!.events.onDashEnd?.(this.#contexts[r.slot]!, center, dash.target);
    this.#faceNewActions(firstCue, dash.facing ?? raidPointFacing(dash.from, dash.to));
    this.#impact(r, dash.skill, 'dashEnd', center, dash.target);
  }
  #recordLanding(r: Runner, skill: Skill, point: RaidPoint, facing?: number, legacy = false) {
    const cue = this.#record(r, skill, point, 'ground', { facing });
    if (!legacy) cue.motionImpact = { point: cue.to, tick: this.tick, height: 0 };
    return cue.to;
  }
  #basicTarget(r: Runner, target: RaidTarget) {
    if (target === 'wagon') {
      if (!raidHasWagon(this) || r.walkBackward) return;
      const point = wagonSectorContact(r, this.tick, RAID_BASIC_HALF_ANGLE);
      return point ? this.#visibleWagonSide(r, point) : undefined;
    }
    const point = this.#visibleTarget(r, target);
    const facing = r.walkBackward ? raidMovementFacing(r) : 0;
    return point && inBasicAttackArc(r, point, facing) ? point : undefined;
  }
  #autoAttack(r: Runner) {
    const stats = r.stats;
    let nearest = raidBasicReach(r, this.tick);
    let target: RaidTarget | undefined;
    let point: RaidPoint | undefined;
    const candidates = r.taunt ? [r.taunt.from] : RAID_TARGETS;
    for (const candidate of candidates) {
      const position = this.#basicTarget(r, candidate);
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
    const basicSpeed = HEROES[r.hero].cooldown / r.basic;
    const cue = this.#record(
      r,
      'basic',
      point,
      undefined,
      basicSpeed === 1 ? undefined : { basicSpeed },
    );
    const contact =
      this.rulesVersion >= RAID_CAST_TIMING_VERSION && (r.hero === 'hammer' || r.hero === 'kaiken')
        ? Math.ceil(attackTiming[r.hero].basic / basicSpeed)
        : 0;
    this.#scheduleRelease(cue, contact, () => {
      if (contact) {
        const at = this.#basicTarget(r, target);
        if (!at || distance(r, at) > raidBasicReach(r, this.tick) || r.blindUntil > this.tick)
          return;
      }
      this.#strike(r, target, attack?.amount ?? stats.basicAttack);
    });
  }
  #advanceRunnerMovement(previous: Array<RaidPoint & { height: number }> | null) {
    for (const r of this.#runners) {
      for (const skill of [0, 1, 2, 3]) if (r.cooldowns[skill]!) r.cooldowns[skill]!--;
      advanceRaidDisplacement(r);
      if (r.respawn) {
        if (--r.respawn === 0) {
          r.hp = r.stats.hp;
          if (r.jetFuel !== undefined) r.jetFuel = JET_CAPACITY;
          r.x = spawnX[r.slot]!;
          r.z = -6;
          if (previous) previous[r.slot] = { x: r.x, z: r.z, height: 0 };
          this.#heroes[r.slot]!.events.onRespawn?.(this.#contexts[r.slot]!);
          if (this.rulesVersion >= 43) {
            r.shield = 0;
            r.respawnInvulnerableUntil = this.tick + RAID_RESPAWN_INVULNERABILITY_TICKS;
          } else r.shield = 45;
        }
        continue;
      }
      if (actionLocked(r)) {
        interruptRaidTravel(r, !!r.stunned);
        this.#cancelCharge(r.slot);
      }
      if (r.spinTicks && this.#contexts[r.slot]!.controlImmune()) r.slows.length = 0;
      const next = raidRunnerPositionAfter(r, 1);
      r.appliedBrake = raidBrakeAfter(r, 1);
      r.x = next.x;
      r.z = next.z;
      if (r.leap) r.leap = { ...r.leap, elapsed: r.leap.elapsed + 1 };
      if (r.silenced) r.silenced--;
      advanceSlows(r);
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
  #advanceRunnerActions(previous: Array<RaidPoint & { height: number }> | null) {
    // Everyone moves before checking range so runner ordering cannot change who gets a hit.
    for (const r of this.#runners) {
      if (r.dash) {
        const dash = r.dash;
        if (dash.struck && previous) {
          const attack = raidSkill(r.hero, dash.skill).attack;
          if (attack.kind === 'dashPath')
            strikeAlongDash(this.#contexts[r.slot]!, dash.skill, attack, dash.struck, previous);
        }
        if (++dash.elapsed === dash.ticks) this.#finishDash(r);
      } else if (r.leap?.elapsed === RAID_LEAP_TICKS) {
        const { skill, from, to, elapsed } = r.leap;
        const legacy = this.rulesVersion < RAID_LANDING_IMPACT_VERSION;
        const impact = legacy ? raidGroundPointAfter(to, elapsed) : r;
        r.leap = null;
        const center = this.#recordLanding(r, skill, impact, raidPointFacing(from, to), legacy);
        this.#impact(r, skill, 'land', center);
      } else if (
        !r.trainingDummy &&
        !this.#guidedDuel &&
        !r.respawn &&
        !r.leap &&
        !r.basic &&
        r.blindUntil <= this.tick &&
        !actionLocked(r) &&
        !r.spinTicks &&
        !this.#charging.has(r.slot)
      )
        this.#autoAttack(r);
      if (r.launchDuration && --r.jumping === 0) r.launchDuration = 0;
      if (r.stunned) r.stunned--;
      if (r.staggered) r.staggered--;
      if (r.staggerGuard) r.staggerGuard--;
      if (r.spin) {
        const spin = r.spin;
        if (--spin.remaining % spin.interval === 0) this.#impact(r, spin.skill, 'spinPulse');
        if (!spin.remaining) r.spin = null;
      }
    }
  }
  #resolveCombatTick(previous: Array<RaidPoint & { height: number }> | null) {
    for (const r of this.#runners) {
      const events = this.#heroes[r.slot]!.events;
      const combat = this.#contexts[r.slot]!;
      if (!r.respawn) events.onBeforeHits?.(combat);
      events.advanceProjectiles?.(combat);
    }
    if (raidHasWagon(this))
      this.#boss.step(this.tick, this.runners, raidRunnerHeight, this.#bossHit);
    if (previous)
      this.#projectiles.step(
        this.runners,
        previous,
        this.tick,
        raidRunnerHeight,
        (slot, target, skill, hit) => {
          const c = this.#contexts[slot]!;
          if (!this.#heroes[slot]!.events.onProjectileContact?.(c, target, skill))
            c.strike(target, hit, skill);
        },
        raidHasWagon(this),
      );
    this.#homingShots.step(this.#contexts, this.runners, this.tick);
    this.#fields.step(this.tick, this.#contexts);
    this.#releaseCasts(false);
    this.#hits.resolve(this.tick);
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
    // Release at the end of the charge tick, from the caster's current position.
    // The first flight step always belongs to the next tick, even when other bolts are in flight.
    this.#releaseCasts(true);
  }
  step() {
    if (this.#result) return;
    this.#tick++;
    this.#projectiles.beginTick();
    const previous =
      this.projectiles.length || this.runners.some((r) => r.dash?.struck)
        ? this.runners.map((r) => ({ x: r.x, z: r.z, height: raidRunnerHeight(r) }))
        : null;
    while (this.#actions.length) {
      const first = this.#actions[0]!;
      if (this.#tick - first.tick < Math.max(40, (first.fieldTicks ?? 0) + 4)) break;
      this.#actions.shift();
    }
    this.#advanceRunnerMovement(previous);
    this.#advanceRunnerActions(previous);
    this.#resolveCombatTick(previous);
    for (const r of this.#runners) {
      if (r.respawn || actionLocked(r)) this.#cancelCharge(r.slot);
      // The first rendered pose after a hit already belongs to the interrupted motion.
      if (this.rulesVersion >= 40 && r.stunned) this.#interruptStunnedCast(r);
      if (actionLocked(r)) interruptRaidTravel(r, !!r.stunned);
      // A remembered target belongs to this life, even if the same slot later respawns.
      if (r.respawn || (typeof r.lastStrike === 'number' && this.#runners[r.lastStrike]!.respawn))
        r.lastStrike = null;
      if (r.respawn || (r.lastWard !== null && this.#runners[r.lastWard]!.respawn))
        r.lastWard = null;
      this.#heroes[r.slot]!.events.onTickEnd?.(this.#contexts[r.slot]!);
    }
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
    if (this.#training) return;
    const [blue, red] = this.#hits.damage;
    // Read the settled tick. A tie preserves the last outright lead, including on the final tick.
    if (blue !== red) {
      const leader = blue > red ? 0 : 1;
      if (this.#lastLeader !== null && leader !== this.#lastLeader) this.#leadChanges++;
      this.#lastLeader = leader;
    }
    if (Math.max(blue, red) >= WAGON_HP || this.#tick >= ROUND_TICKS) {
      const destroyed = Math.max(blue, red) >= WAGON_HP;
      const draw = blue === red || (blue >= WAGON_HP && red >= WAGON_HP);
      this.#result = {
        reason: destroyed ? 'destruction' : 'time',
        winner: draw ? 'draw' : blue > red ? 0 : 1,
      };
    }
  }
}
