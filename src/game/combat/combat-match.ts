import { skillAmount } from './skill-amount.ts';
import { heroMotionProfile } from '#content/combat/hero-motion.ts';
import { advanceSkillCooldowns, startSkillCooldown } from './skills/skill-cooldowns.ts';
import {
  areaHeightReach,
  shotHeight,
  BASIC_HALF_ANGLE,
  steerCharge,
  type CombatGround,
  type CombatSight,
  type SightAim,
} from './combat-ground.ts';
import { fallFromSkill, interruptTravel } from './movement/forced-motion.ts';
import { CombatTick } from './combat-tick.ts';
import { authoredCombatHz, authoredTicksAtRate, secondsToTicks } from '../session/tick-time.ts';
import {
  basicContactSeconds,
  projectileReleaseTicks,
  skillRecoveryTicks,
} from '#content/combat/attack-timing.ts';
import {
  actionLocked,
  advanceSilenceAndSlows,
  advanceStunAndStagger,
  controlHeld,
} from './crowd-control.ts';
import { pruneStatEffects, statEffectTotals } from './stat-effects.ts';
import { advanceAir, startJump } from './movement/air-movement.ts';
import { PAWN_JUMP_BEHAVIOR } from '../pawn/movement/air-movement.ts';
import {
  brakeAfter,
  readMovementInput,
  steeringStrength,
  type MovementInput,
} from './movement/movement-input.ts';
import { triggerAttack } from './skills/skill-execution.ts';
import { isDirectionalDash } from './skills/skill-rule.ts';
import { measureSkill } from './skills/skill-range.ts';
import { strikeAlongDash } from './movement/dash-path.ts';
import { areaRadius, areaTargets, inAttackLane } from './attack-area.ts';
import {
  attackArea,
  attackWindupTicks,
  dashContactAttack,
  type HitRule,
  type AreaAttack,
} from './attack-rule.ts';
import {
  aimFromRelease,
  unitDirection,
  type AimedPoint,
  type ShotDirection,
} from './projectiles/projectile-contact.ts';
import type { Regeneration } from './regeneration.ts';
import { CAST_BUFFER_SECONDS, CAST_TIME_SECONDS, type BufferedCast } from './skills/cast-buffer.ts';
import { projectileTargets } from './projectiles/projectile-targets.ts';
import { Projectiles, type ProjectileLaunch } from './projectiles/projectiles.ts';
import {
  TargetedAttacks,
  type TargetedDelivery,
  type TargetImpact,
  type TrackTarget,
} from './damage/targeted-attacks.ts';
import { CombatFields } from './combat-fields.ts';
import {
  deployableActive,
  deployablePoint,
  isDeploymentTarget,
  type DeploymentTargetId,
  type Deployable,
} from './deployables.ts';
import { advanceDisplacement } from './movement/displacement.ts';
import { CombatHitResolution, type CombatHitRules } from './damage/hit-resolution.ts';
import { CombatActionTimeline } from './action-timeline.ts';
import {
  activeCombatAction,
  combatActionFacing,
  combatAimFacing,
  pointFacing,
} from './combat-facing.ts';
import { combatantHeight } from './combatant-height.ts';
import { heroDefinition } from '../heroes/hero-catalog.ts';
import { attackInfusions } from '../heroes/infusion.ts';
import { infusionFor } from './element.ts';
import { afflict, lingeringHit } from './affliction.ts';
import { feetHeight, pitFallShare, settleOnGround } from './combat-floor.ts';
import { areaReaches, type AreaReach } from './area-reach.ts';
import { poweredSkill } from '../heroes/hero-power.ts';
import { heroKit, type HeroId } from '../heroes/hero-id.ts';
import type { CombatSkillDefinition } from './skills/skill-rule.ts';
import { castInput, skillAimKind } from './skills/skill-input.ts';
import { canUseCombatSkill } from './skills/skill-availability.ts';
import { heroSkillCooldown, reducedSkillCooldown } from '#content/combat/hero-cooldowns.ts';
import type { DashOptions, HeroCombat, HeroRuntime } from '../heroes/hero-definition.ts';
import { resolveSkill, type SkillGeometry, type TargetRead } from './skills/skill-targeting.ts';
import { LastAim } from './last-aim.ts';
import { planarDistance as distance } from '../../shared/math.ts';
import { isAirborne, leapTravelTicks } from './movement/air-timing.ts';
import {
  respawnProtected,
  untargetable,
  type CombatAction,
  type CombatAim,
  type CombatPoint,
  type CombatantView,
  type CombatTarget,
  type CombatTraining,
  type DamageTarget,
  type Combatant,
  type Skill,
  type Team,
} from './combat-state.ts';
import type { Hittable, Targetable } from './combat-target.ts';

type CombatSample = Array<CombatPoint & { height: number; floor: number }> | null;
/** A bearing supplied by a direct attack, with no selected target. */
export interface DirectBasicAttack {
  readonly facing: number;
  readonly slope?: number;
  /** What the player aimed at; see `ShotDirection.at`. */
  readonly at?: AimedPoint;
}
type CombatInput = {
  guidedSlot?: number;
  aimYaw?: number | DirectBasicAttack;
  directPresses?: readonly (DirectBasicAttack | undefined)[];
};

interface CombatObjective extends Hittable<CombatTarget>, Targetable<CombatTarget> {
  sectorContact(from: CombatPoint, tick: number, halfAngle: number): CombatPoint | null;
  segmentContact(
    from: CombatPoint,
    to: CombatPoint,
    tick: number,
    padding?: number,
    previousTick?: number,
  ): number | null;
  visiblePoint(
    combatant: CombatantView,
    near: CombatPoint,
    tick: number,
    aim?: SightAim,
  ): CombatPoint | undefined | null;
}

export interface NpcBasicAttack {
  readonly projectile?: { readonly speed: number; readonly halfWidth: number };
  readonly reach: number;
  readonly windupSeconds: number;
  readonly targetHeight: number;
}

export interface CombatMatchOptions {
  readonly fieldObjects?: readonly Deployable[];
  readonly roster: { combatants: Combatant[]; runtimes: HeroRuntime[] };
  readonly tickRate: number;
  readonly rulesVersion: number;
  readonly hitRules: CombatHitRules;
  readonly respawn: {
    position(slot: number): CombatPoint;
    protectionTicks(slot: number): number;
  };
  readonly skillGeometry: (combatant: CombatantView) => SkillGeometry;
  readonly ground: CombatGround;
  readonly sight: CombatSight;
  /** Where a combatant faces while no action or travel turns it. Its steering yaw when absent. */
  readonly idleFacing?: (combatant: CombatantView) => number;
  /**
   * The way a combatant's front points for attacks it does not aim, such as a sword's cone.
   * Its heading when absent, as on open ground. The wagon chase holds it to the road ahead.
   */
  readonly forward?: (combatant: CombatantView) => number;
  readonly objective?: CombatObjective;
  readonly targets?: readonly CombatTarget[];
  readonly training?: CombatTraining;
  /** A combatant's skill as it plays now, its powers applied. */
  readonly skill?: (combatant: CombatantView, slot: Skill) => CombatSkillDefinition;
  readonly projectileBody?: (
    combatant: CombatantView,
  ) => { height: number; radius: number } | undefined;
  readonly npcBasicAttack?: (combatant: CombatantView) => NpcBasicAttack | undefined;
  /**
   * How a combatant regains health on its own, or nothing for one that does not, such as a
   * monster. The mode decides who regenerates; nobody does when absent.
   */
  readonly regeneration?: (combatant: CombatantView) => Regeneration | undefined;
}

/** The authority advances exactly one tick per step. All damage in a tick resolves together. */
export class CombatMatch {
  readonly #training?: CombatTraining;
  readonly #projectileBody?: CombatMatchOptions['projectileBody'];
  get training(): Readonly<CombatTraining> | undefined {
    return this.#training;
  }
  readonly #ground: CombatGround;
  readonly #sight: CombatSight;
  readonly #idleFacing?: CombatMatchOptions['idleFacing'];
  readonly #forward?: CombatMatchOptions['forward'];
  readonly #skillGeometry: readonly SkillGeometry[];
  readonly #objective?: CombatObjective;
  readonly #fieldObjects?: readonly Deployable[];
  readonly #respawn: CombatMatchOptions['respawn'];
  readonly #targetSlots: readonly CombatTarget[];
  readonly rulesVersion: number;
  readonly #combatants: Combatant[];
  readonly #heroes: HeroRuntime[];
  readonly #contexts: (HeroCombat & TargetRead)[];
  readonly #lastAim: LastAim[];
  readonly #bufferedCasts: (BufferedCast | null)[];
  /** The tick each slot's last cast recovery ends; skills pressed before it wait. */
  readonly #recoveredAt: number[];
  readonly #regeneration?: CombatMatchOptions['regeneration'];
  /** The tick each slot last took damage, shielded or not. */
  readonly #hurtAt: number[];
  /** Regeneration earned below one HP, by slot, so health and its numbers stay whole. */
  readonly #regenCarry: number[];

  readonly #skill: NonNullable<CombatMatchOptions['skill']>;
  readonly #npcBasicAttack?: CombatMatchOptions['npcBasicAttack'];

  readonly #combatTick: CombatTick<CombatSample, CombatInput>;
  readonly #hits: CombatHitResolution;
  readonly #projectiles = new Projectiles<HeroId, Skill, DamageTarget>();
  readonly #targeted = new TargetedAttacks<HeroId, Skill | 'basic'>(
    (caster, target, from) => this.position(this.#combatants[caster]!, target, from) ?? null,
  );
  readonly #timeline: CombatActionTimeline;
  readonly #basicProjectiles = new Projectiles<HeroId, 'basic', DamageTarget>();
  get basicProjectiles() {
    return this.#basicProjectiles.active;
  }
  get projectiles() {
    return this.#projectiles.active;
  }
  get homingShots() {
    return this.#targeted.homingShots;
  }
  get endedProjectiles() {
    return this.#projectiles.ended;
  }
  readonly #fields: CombatFields;
  get actions(): readonly CombatAction[] {
    return this.#timeline.actions;
  }
  get areaImpacts() {
    return this.#timeline.areaImpacts;
  }
  constructor({
    roster,
    tickRate,
    rulesVersion,
    hitRules,
    respawn,
    ground,
    sight,
    idleFacing,
    forward,
    skillGeometry,
    objective,
    fieldObjects,
    targets,
    training,
    npcBasicAttack,
    projectileBody,
    regeneration,
    skill = (combatant, slot) => {
      const definition = heroDefinition(combatant.hero);
      return poweredSkill(definition.skills[slot], slot, definition.powers, combatant.rageLoadout);
    },
  }: CombatMatchOptions) {
    this.#ground = ground;
    this.#sight = sight;
    this.#idleFacing = idleFacing;
    this.#forward = forward;
    this.#skillGeometry = roster.combatants.map(skillGeometry);
    this.#fields = new CombatFields(
      (point, ticks) => this.#skillGeometry[0]!.groundPointAfter(point, ticks),
      hitRules.forceMotion,
    );
    this.#objective = objective;
    this.#fieldObjects = fieldObjects;
    this.#respawn = respawn;
    this.#training = training;
    this.#projectileBody = projectileBody;
    this.#npcBasicAttack = npcBasicAttack;
    this.#targetSlots = targets ?? roster.combatants.map((combatant) => combatant.slot);
    // Bodies start on the ground where they are placed.
    for (const combatant of roster.combatants) {
      const floor = ground.floorAt?.(combatant);
      if (floor !== undefined) combatant.floor = floor;
    }
    this.#combatTick = new CombatTick<CombatSample, CombatInput>(tickRate, {
      prepare: () => this.#prepareCombatTick(),
      move: (sample) => this.#advanceMovement(sample),
      act: (sample, input) => this.#advanceActions(sample, input),
      beforeContacts: ({ guidedSlot }) => this.#advanceBeforeContacts(guidedSlot !== undefined),
      projectiles: (sample) => this.#advanceProjectiles(sample),
      homingShots: () => this.#advanceHomingShots(),
      fields: () => this.#fields.step(this.tick, this.#contexts),
      releaseWindups: (afterHits) => this.#timeline.releaseDue(this.tick, afterHits),
      resolveHits: () => {
        this.#hits.resolve(this.tick);
        this.#recordTrainingDamage();
      },
      finish: () => {
        this.#finishCombatTick();
        this.#castBuffered();
        this.#regenerate();
      },
    });
    this.rulesVersion = rulesVersion;
    this.#skill = skill;
    const { combatants, runtimes } = roster;
    this.#combatants = combatants;
    this.#heroes = runtimes;
    this.#timeline = new CombatActionTimeline(combatants, runtimes, (combatant, slot) =>
      this.#skill(combatant, slot),
    );
    this.#contexts = this.#combatants.map((r) => this.#combat(r));
    this.#lastAim = combatants.map(() => new LastAim());
    this.#bufferedCasts = combatants.map(() => null);
    this.#recoveredAt = combatants.map(() => 0);
    this.#hurtAt = combatants.map(() => 0);
    this.#regenCarry = combatants.map(() => 0);
    this.#regeneration = regeneration;
    this.#hits = new CombatHitResolution(
      this.#contexts,
      (slot) => this.#heroes[slot]!.events,
      (slot) => {
        this.#targeted.loseTarget(slot);
        this.#timeline.cancelPendingFields(slot, this.tick);
        this.#lastAim[slot] = new LastAim();
        this.#bufferedCasts[slot] = null;
        this.#recoveredAt[slot] = 0;
        for (const aim of this.#lastAim) aim.forgetTarget(slot);
        const events = this.#heroes[slot]!.events;
        if (events.onKnockout) return events.onKnockout(this.#contexts[slot]!);
        events.deployment?.clear();
        this.#heroes[slot] = heroDefinition(this.#combatants[slot]!.hero).create();
      },
      hitRules,
      (id) => this.#deployable(id),
      this.#skill,
    );
  }
  get combatants(): readonly CombatantView[] {
    return this.#combatants;
  }
  positionAfter(combatant: CombatantView, ticks: number) {
    return this.#ground.positionAfter(combatant, ticks);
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
  get tickRate() {
    return this.#combatTick.tickRate;
  }
  get tick() {
    return this.#combatTick.tick;
  }
  get result(): Readonly<{ reason: string; winner: Team | 'draw' }> | null {
    return null;
  }
  protected enqueueHit(hit: Parameters<CombatHitResolution['enqueue']>[0]) {
    this.#hits.enqueue(hit);
  }
  protected beforeContacts() {}
  /** Give the combatant in `slot` another loadout: ranks and grown skill damage take effect now. */
  protected replaceLoadout(slot: number, loadout: Combatant['rageLoadout']) {
    const combatant = this.#combatants[slot];
    if (combatant) (combatant as { rageLoadout: Combatant['rageLoadout'] }).rageLoadout = loadout;
  }
  /**
   * Stand `r` on the ground under it now, on ground with height: after it was put somewhere (a
   * spawn, a blink, a move by its mode) or came down from a flight. Its last safe footing is
   * forgotten, so a pit cannot send it back to where it was before.
   */
  protected placeOnGround(r: Combatant) {
    const ground = this.#ground.floorAt?.(r);
    if (ground === undefined) return;
    r.floor = ground;
    r.footing = undefined;
  }
  protected combatantAt(slot: number) {
    return this.#combatants[slot];
  }
  #active(slot: number) {
    const r = this.#combatants[slot];
    return r && !r.trainingDummy && !r.respawn && !this.result ? r : undefined;
  }
  move(slot: number, side: number, brake: number, heading: number | boolean = false) {
    const input = readMovementInput(
      typeof heading === 'number'
        ? { side, brake, yaw: heading }
        : { side, brake, retreat: heading },
    );
    return input !== null && this.applyMovement(slot, input);
  }
  applyMovement(slot: number, input: MovementInput) {
    const r = this.#active(slot);
    if (!r) return false;
    r.side = input.side;
    r.brake = input.brake;
    r.yaw = input.yaw;
    r.steeringStrength = steeringStrength(input);
    if (r.dash?.airSteering && r.steeringStrength) r.dash.facing = r.yaw;
    if (r.dash?.steeredRun && r.steeringStrength) steerCharge(r.dash, r, r.yaw);
    return true;
  }
  jump(slot: number, held?: boolean) {
    const r = this.#active(slot);
    if (!r || !startJump(r, held)) return false;
    if (held !== false && this.#timeline.pending(slot)?.cue.skill === 'basic')
      this.#timeline.cancelRelease(slot, this.tick);
    return true;
  }
  actionTargetPoint(slot: number, target: CombatTarget) {
    const r = this.#combatants[slot];
    if (!r || target === slot) return;
    if (typeof target !== 'number') return this.position(r, target);
    const other = this.#combatants[target];
    if (!other || other.respawn) return;
    if (other.team === r.team) return other;
    if (untargetable(other, this.tick)) return;
    if ((other.heroView.concealedUntil ?? 0) <= this.tick) return other;
  }
  protected position(
    r: Combatant,
    target: DamageTarget,
    from: CombatPoint = r,
  ): CombatPoint | Combatant | undefined {
    if (this.#objective && target === this.#objective.id)
      return this.#objective.aimPoint(from, this.tick);
    if (isDeploymentTarget(target)) {
      const deployable = this.#deployable(target);
      return deployable &&
        deployable.vitals.team !== r.team &&
        deployableActive(deployable, this.tick)
        ? deployablePoint(deployable, from)
        : undefined;
    }
    const other = typeof target === 'number' ? this.#combatants[target] : undefined;
    return other && other.team !== r.team && !other.respawn && !untargetable(other, this.tick)
      ? other
      : undefined;
  }
  protected visibleTarget(r: Combatant, target: DamageTarget, aim?: SightAim) {
    const point = this.position(r, target);
    if (!point) return;
    if (target === this.#objective?.id) return this.#visibleObjective(r, point, aim);
    if ('heroView' in point && (point.heroView.concealedUntil ?? 0) > this.tick) return;
    const height = 'jumping' in point ? 1 + combatantHeight(point) : 1;
    if (this.#sight.canSee(r, point, height, aim)) return point;
  }
  #visibleObjective(r: Combatant, near: CombatPoint, aim?: SightAim) {
    return this.#objective!.visiblePoint(r, near, this.tick, aim) ?? undefined;
  }
  canAimGround(slot: number, point: CombatPoint, skill: Skill = 2) {
    const r = this.#active(slot);
    if (!r) return false;
    const kind = this.#skill(r, skill).kind;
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
        this.#sight.canSee(caster, recipient, 1 + combatantHeight(recipient), 'ward'))
    );
  }
  canShield(slot: number, ally: number) {
    const caster = this.#active(slot);
    return (
      !!caster &&
      heroDefinition(caster.hero).skills.some(
        (rule) =>
          (rule.kind === 'ward' || (rule.kind === 'target' && rule.allyEffect)) &&
          this.#wardInRange(slot, ally, rule.range),
      )
    );
  }
  canTarget(slot: number, target: CombatTarget) {
    return !this.#combatants[slot]?.respawn && this.canSeeTarget(slot, target);
  }
  canSeeTarget(slot: number, target: CombatTarget) {
    const r = this.#combatants[slot];
    return !!r && !this.result && !!this.visibleTarget(r, target);
  }
  /** The targets an area meets: inside its radius, at the heights its kind reaches (`AreaReach`). */
  #areaTargets(r: Combatant, center: CombatPoint, radius: number, reach: AreaReach = 'burst') {
    const ground = this.#ground.areaFloorAt?.(center) ?? this.#ground.floorAt?.(center);
    return this.#targetSlots.filter((id) => {
      const point = this.position(r, id, center);
      return (
        point &&
        distance(center, point) <= radius &&
        (!('floor' in point) || areaReaches(reach, point as Combatant, ground))
      );
    });
  }
  #damageableDeployables(excludeTeam?: Team) {
    const targets: Deployable[] = [];
    for (const item of this.#fieldObjects ?? [])
      if (item.vitals.team !== excludeTeam && deployableActive(item, this.tick)) targets.push(item);
    for (const { events } of this.#heroes) {
      for (const deployable of events.deployment?.items ?? []) {
        if (deployable.vitals.team !== excludeTeam && deployableActive(deployable, this.tick))
          targets.push(deployable);
      }
    }
    return targets;
  }
  #deployable(id: DeploymentTargetId) {
    const field = this.#fieldObjects?.find((item) => item.targetId === id);
    if (field) return field;
    for (const { events } of this.#heroes) {
      const deployable = events.deployment?.items.find((item) => item.targetId === id);
      if (deployable) return deployable;
    }
  }
  #inHealingArea(caster: Combatant, ally: Combatant, center: CombatPoint, radius: number) {
    return !ally.respawn && ally.team === caster.team && distance(ally, center) <= radius;
  }
  #combat(r: Combatant): HeroCombat & TargetRead {
    const geometry = this.#skillGeometry[r.slot]!;
    return {
      self: r,
      tickRate: this.tickRate,
      stats: r.stats,
      skillCooldown: (skill) =>
        reducedSkillCooldown(
          heroSkillCooldown(
            r.hero,
            skill,
            this.#skill(r, skill).cooldownTicks,
            skill === 3 ? 1 : r.rageLoadout.ranks?.[skill],
            this.tickRate,
          ),
          r.modifiers,
        ),
      tick: () => this.tick,
      position: (id, from) => this.position(r, id, from),
      ally: (id) => {
        const ally = this.#combatants[id];
        return ally?.team === r.team && !ally.respawn ? ally : undefined;
      },
      enemies: (p, radius, reach) => this.#areaTargets(r, p, radius, reach),
      opponentCount: (center, radius) => {
        let count = 0;
        for (const opponent of this.#combatants)
          if (opponent.team !== r.team && !opponent.respawn && distance(center, opponent) <= radius)
            count++;
        return count;
      },
      isObjective: (target) => target === this.#objective?.id,
      damageTargets: (p, radius, reach) => {
        const targets: DamageTarget[] = this.#areaTargets(r, p, radius, reach);
        for (const deployable of this.#damageableDeployables(r.team))
          if (distance(p, deployablePoint(deployable, p)) <= radius)
            targets.push(deployable.targetId);
        return targets;
      },
      damageTargetsAlong: (origin, direction, length, halfWidth) => {
        const { dx, dz } = direction;
        const end = { x: origin.x + dx * length, z: origin.z + dz * length };
        const candidates = this.#contexts[r.slot]!.damageTargets(origin, length + halfWidth);
        return candidates.filter((target) => {
          if (target === this.#objective?.id)
            return this.#objective.segmentContact(origin, end, this.tick) !== null;
          return inAttackLane(origin, this.position(r, target)!, direction, length, halfWidth);
        });
      },
      isRespawnProtected: (target) => respawnProtected(this.position(r, target), this.tick),
      forwardYaw: () => this.#forward?.(r) ?? r.yaw,
      sectorTargetContact: (target, center, halfAngle, radius, yaw) => {
        if (target !== this.#objective?.id) return undefined;
        if (yaw !== undefined) return false;
        const contact = this.#objective.sectorContact(center, this.tick, halfAngle);
        return contact !== null && distance(center, contact) <= radius;
      },
      allies: (p, radius) =>
        this.#combatants
          .filter((ally) => this.#inHealingArea(r, ally, p, radius))
          .map((ally) => ally.slot),
      controlImmune: () =>
        respawnProtected(r, this.tick) ||
        r.controlGuardUntil > this.tick ||
        !!this.#heroes[r.slot]!.events.resistsControl?.(r),
      height: combatantHeight,
      groundPointAfter: geometry.groundPointAfter,
      groundAreaActive: geometry.groundAreaActive,
      targetPoint: (id, from = r) => {
        if (typeof id === 'number') return this.#combatants[id] ?? null;
        if (id !== this.#objective?.id) return null;
        const nearest = this.#objective.aimPoint(from, this.tick);
        return this.#visibleObjective(r, nearest, 'target') ?? nearest;
      },
      canTarget: (id) => !!this.#active(r.slot) && !!this.visibleTarget(r, id, 'target'),
      canShield: (id, range) => this.#wardInRange(r.slot, id, range),
      alliesInArea: (p, radius) =>
        this.#combatants.filter((ally) => this.#inHealingArea(r, ally, p, radius)).length,
      facing: (target = r.slot) =>
        typeof target !== 'number'
          ? 0
          : (combatActionFacing(
              this.#combatants[target]!,
              activeCombatAction(this.#timeline.actions, target, this.tick),
            ) ??
            this.#idleFacing?.(this.#combatants[target]!) ??
            this.#combatants[target]!.yaw),
      record: (skill, p, phase, detail) =>
        this.#timeline.record(this.#contexts[r.slot]!, skill, p, phase, detail),
      recordAreaImpact: (skill, { x, z }, radius) =>
        this.#timeline.recordAreaImpact({ x, z, tick: this.tick, slot: r.slot, skill, radius }),
      haste: (id, ticks, percent) => {
        const hasted = this.#combatants[id]!;
        hasted.hasteTicks = authoredTicksAtRate(ticks, this.tickRate);
        hasted.hastePercent = percent;
      },
      strike: (id, hit, skill, designated, contact) => {
        this.#strike(r, id, skillAmount(r, skill, hit), skill, designated, hit, contact);
      },
      afflict: (target, { key, element, skill, powerScale, formula, pulses }) => {
        r.afflictions = afflict(
          r.afflictions,
          {
            key,
            target,
            element,
            skill,
            amount: skillAmount(r, skill, { powerScale, formula }),
            hit: lingeringHit(powerScale),
            everyTicks: this.tickRate,
            pulses,
          },
          this.tick,
        );
      },
      skillRule: (slot) => this.#skill(r, slot),
      affliction: (target, key) =>
        r.afflictions.find((held) => held.key === key && held.target === target),
      deliverAt: ({ target, skill, hit, delivery, designated, track }) =>
        this.#deliverAt(
          r,
          target,
          skill,
          delivery,
          (point) => this.#contexts[r.slot]!.strike(target, hit, skill, designated, point),
          track,
        ),
      placeField: (skill, point, radius, pulse) =>
        this.#fields.place(
          r.slot,
          skill,
          this.tick,
          point,
          radius,
          this.tickRate === authoredCombatHz
            ? pulse
            : {
                ...pulse,
                intervalTicks: authoredTicksAtRate(pulse.intervalTicks, this.tickRate),
                ...(pulse.firstTicks !== undefined && {
                  firstTicks: authoredTicksAtRate(pulse.firstTicks, this.tickRate),
                }),
              },
          attackArea(this.#skill(r, skill).attack)?.reach,
        ),
      dash: (skill, to, ticks, options) => this.#startDash(r, skill, to, ticks, options),
      blink: (skill, point, aim) => {
        const cue = this.#timeline.record(this.#contexts[r.slot]!, skill, aim);
        const bounded = geometry.bound(point, 0);
        // On ground with walls a blink comes down where a body may stand.
        const to = this.#ground.landingPoint?.(r, bounded) ?? bounded;
        r.displacement = undefined;
        r.x = to.x;
        r.z = to.z;
        this.placeOnGround(r);
        cue.motionImpact = { point: to, tick: this.tick, height: combatantHeight(r) };
      },
      recordLanding: (skill) => {
        const center = this.#recordLanding(r, skill, r);
        this.#impact(r, skill, 'land', center);
      },
      finishDash: () => this.#finishDash(r),
      fallFromSkill: () => fallFromSkill(r),
      counter: (skill) => this.#impact(r, skill, 'counter'),
      fire: (skill, direction, attack) => this.#fireProjectile(r, skill, direction, { attack }),
      fireAt: (skill, target, point, attack) => {
        if (attack.kind === 'lockedProjectile') {
          const direction = unitDirection(point.x - r.x, point.z - r.z);
          if (direction)
            this.#fireProjectile(r, skill, direction, { attack, lockedTarget: target });
          return;
        }
        const cue = this.#timeline.record(this.#contexts[r.slot]!, skill, point);
        this.#timeline.scheduleRelease(
          cue,
          this.tick,
          attackWindupTicks(attack, this.tickRate) ??
            projectileReleaseTicks(r.hero, skill, this.tickRate),
          () => {
            if (this.position(r, target))
              this.#deliverAt(
                r,
                target,
                skill,
                {
                  kind: 'homing',
                  speed: attack.speed,
                  origin: { x: r.x, z: r.z, height: combatantHeight(r) + 1 },
                  advanceOnLaunch: true,
                },
                (contact) => {
                  if (!contact) return;
                  if (
                    heroMotionProfile(r.hero).homingImpactSkill === skill &&
                    contact.height !== undefined
                  ) {
                    const { x, z, height } = contact;
                    cue.motionImpact = { tick: this.tick, point: { x, z }, height };
                  }
                  const combat = this.#contexts[r.slot]!;
                  combat.strike(target, attack.hit, skill, true, contact);
                  const splash = attack.splash;
                  if (splash)
                    for (const id of areaTargets(
                      combat,
                      splash.area,
                      contact,
                      areaRadius(splash.area, combat),
                    ))
                      if (id !== target) combat.strike(id, splash.hit, skill);
                },
              );
            else cue.cancelledAt = this.tick;
          },
          true,
        );
      },
      strikeArea: (cast, attack) => {
        const c = this.#contexts[r.slot]!;
        const windup = attackWindupTicks(attack, this.tickRate);
        if (windup) {
          const cue = this.#timeline.actions.at(-1)!;
          this.#timeline.scheduleRelease(cue, this.tick, windup, () => {
            const center = { x: r.x, z: r.z };
            cue.impactOrigin = center;
            for (const id of areaTargets(c, attack.area, center, cast.radius))
              c.strike(id, attack.hit, cast.skill);
          });
        } else {
          for (const id of cast.enemies) c.strike(id, attack.hit, cast.skill);
        }
      },
      heal: (id, amount, skill) =>
        this.#hits.heal(this.tick, r, id, amount, skill === undefined ? undefined : { skill }),
      barrier: (id, amount, ticks, skill) => {
        this.#combatants[id]!.barrier = {
          amount,
          capacity: amount,
          source: this.#skill(r, skill).id,
          until: this.tick + authoredTicksAtRate(ticks, this.tickRate),
        };
      },
      guardControl: (id, ticks) => {
        const ally = this.#combatants[id]!;
        ally.controlGuardUntil = Math.max(
          ally.controlGuardUntil,
          this.tick + authoredTicksAtRate(ticks, this.tickRate),
        );
      },
    };
  }
  /** The skill in `slot` of the combatant in `combatant` as it plays now, its powers applied. */
  skillRule(combatant: number, skill: Skill) {
    return this.#skill(this.#combatants[combatant]!, skill);
  }
  skillRange(slot: number, skill: Skill) {
    const combat = this.#contexts[slot]!;
    return measureSkill(this.#skill(combat.self, skill), combat, skill);
  }
  previewSkill(
    slot: number,
    skill: Skill,
    ground: CombatPoint | null,
    target?: CombatTarget,
  ): CombatAim {
    const c = this.#contexts[slot]!;
    const rule = this.#skill(c.self, skill);
    return resolveSkill(
      c,
      this.#skillGeometry[slot]!,
      rule,
      skill,
      !!this.#active(slot) && canUseCombatSkill(c.self, skill, rule),
      ground,
      target,
    ).preview;
  }
  #repeatInput(slot: number, skill: Skill) {
    const c = this.#contexts[slot];
    if (!c || skillAimKind(this.#skill(c.self, skill)) === 'pulse') return undefined;
    return this.#lastAim[slot]!.input(
      c,
      this.#skill(c.self, skill),
      this.skillRange(slot, skill).range,
    );
  }
  previewRepeat(slot: number, skill: Skill) {
    const aim = this.#repeatInput(slot, skill);
    if (aim === undefined) return null;
    const r = this.#combatants[slot]!;
    const input = castInput(this.#skill(r, skill), r, aim)!;
    return this.previewSkill(slot, skill, input.point, input.target);
  }
  repeatCast(slot: number, skill: Skill) {
    const aim = this.#repeatInput(slot, skill);
    return aim !== undefined && this.cast(slot, skill, aim);
  }
  #fireProjectile(
    combatant: Combatant,
    skill: Skill,
    direction: ShotDirection,
    launch: ProjectileLaunch<CombatTarget>,
  ) {
    const { attack, lockedTarget } = launch;
    const { reach } = attack.flight;
    const point = lockedTarget === undefined ? undefined : this.position(combatant, lockedTarget);
    const cue = this.#timeline.record(
      this.#contexts[combatant.slot]!,
      skill,
      point ?? { x: combatant.x + direction.dx * reach, z: combatant.z + direction.dz * reach },
      undefined,
      lockedTarget === undefined ? undefined : { trackedTarget: lockedTarget },
    );
    const track =
      lockedTarget === undefined
        ? undefined
        : () => {
            const current = this.position(combatant, lockedTarget);
            if (!current) return null;
            const aim =
              unitDirection(current.x - combatant.x, current.z - combatant.z) ?? direction;
            cue.facing = Math.atan2(aim.dx, aim.dz);
            return aim;
          };
    const release = () => {
      const tracked = track ? track() : direction;
      if (!tracked) {
        cue.cancelledAt = this.tick;
        return;
      }
      // On ground with height a shot keeps the height it left at, wherever its caster goes next.
      const height =
        tracked.slope !== undefined
          ? feetHeight(combatant) + shotHeight
          : this.#ground.floorAt
            ? combatant.floor + shotHeight
            : undefined;
      const aim = track ? tracked : aimFromRelease(tracked, combatant, height);
      const trace = this.#projectiles.launch(
        combatant,
        skill,
        aim,
        launch,
        this.tick,
        this.tickRate,
        height,
      );
      if (trace) cue.flightTrace = trace;
      this.#heroes[combatant.slot]!.events.onProjectileRelease?.(
        this.#contexts[combatant.slot]!,
        skill,
      );
      if (attack.kind === 'lockedProjectile' && attack.basicRecoveryAfterReleaseSeconds) {
        const recovery = secondsToTicks(attack.basicRecoveryAfterReleaseSeconds, this.tickRate);
        combatant.basic = Math.max(combatant.basic, recovery);
        cue.recoveryUntil = this.tick + recovery;
      }
    };
    this.#timeline.scheduleRelease(
      cue,
      this.tick,
      attackWindupTicks(attack, this.tickRate) ??
        projectileReleaseTicks(combatant.hero, skill, this.tickRate),
      release,
      true,
      track,
    );
  }
  /**
   * Where `r` stands on ground with hazards: on its feet in a pit it falls, takes a share of its
   * health and is put back where it last stood safely; anywhere else safe, that place is kept.
   */
  #footing(r: Combatant) {
    if (r.jumping || r.air || r.leap || r.dash || r.respawn) return;
    if (this.#ground.hazardAt?.(r) !== 'pit') {
      r.footing = { x: r.x, z: r.z };
      return;
    }
    this.#hits.enqueue({
      from: null,
      environmental: true,
      target: r.slot,
      amount: Math.max(1, Math.round(r.stats.hp * pitFallShare)),
    });
    const back = r.footing ?? { x: r.x, z: r.z };
    r.x = back.x;
    r.z = back.z;
    r.floor = this.#ground.floorAt?.(back) ?? r.floor;
  }
  /** Deal the afflictions `r` keeps whose time has come, and drop those that ran out. */
  #advanceAfflictions(r: Combatant) {
    const c = this.#contexts[r.slot]!;
    r.afflictions = r.afflictions.filter((held) => {
      if (!c.position(held.target)) return false;
      if (this.tick >= held.next) {
        this.#strike(r, held.target, held.amount, held.skill, false, held.hit);
        held.next += held.everyTicks;
        held.remaining--;
      }
      return held.remaining > 0;
    });
  }
  #strike(
    r: Combatant,
    target: DamageTarget,
    amount: number,
    skill?: Skill,
    designated = false,
    rule?: HitRule,
    contact?: CombatPoint,
  ) {
    if (rule?.inheritsBasicHit && r.blindUntil > this.tick) return;
    const point = this.position(r, target);
    if (!point) return;
    // An element laid over the attack rides on its hit; what an earlier hit left behind does not.
    const infusion = rule?.lingering ? undefined : infusionFor(attackInfusions(r), skill);
    if (isDeploymentTarget(target))
      this.#hits.enqueue({ from: r.slot, target, amount, skill, rule });
    else
      this.#hits.enqueue({
        from: r.slot,
        target,
        amount,
        skill,
        designated,
        rule,
        contact,
        ...(infusion && { infusion }),
      });
  }
  #deliverAt(
    r: Combatant,
    target: CombatTarget,
    skill: Skill | 'basic',
    delivery: TargetedDelivery,
    impact: TargetImpact,
    track?: TrackTarget,
  ) {
    this.#targeted.deliver(
      { caster: r.slot, hero: r.hero, skill },
      target,
      this.tick,
      this.tickRate,
      delivery,
      impact,
      track,
    );
  }
  #interruptHeldCast(r: Combatant) {
    const cast = this.#heroes[r.slot]!.events.interruptCast?.(this.#contexts[r.slot]!);
    const travel = (r.dash ?? r.leap)?.skill;
    for (const skill of [cast, travel])
      if (skill !== undefined) this.#timeline.cancelSkill(r.slot, skill, this.tick);
  }
  #startDash(r: Combatant, skill: Skill, point: CombatPoint, ticks: number, options?: DashOptions) {
    // A contact can be a live combatant. Keep the endpoint in the host's frame at release.
    const desired = { x: point.x, z: point.z };
    const rule = this.#skill(r, skill);
    const directionalDash = isDirectionalDash(rule) ? rule : undefined;
    const {
      to,
      aerialVolley,
      aerialFlightOnly,
      aerialGroundAnchored,
      ticks: duration,
    } = this.#ground.planDash(
      r,
      desired,
      ticks,
      options?.runSpeedScale !== undefined
        ? { runSpeedScale: options.runSpeedScale }
        : (directionalDash ?? {}),
    );
    const takeoffHeight = aerialVolley ? combatantHeight(r) : undefined;
    if (aerialVolley) {
      r.jumping = 0;
      r.air = null;
    }
    const facing = directionalDash?.airSteering ? r.yaw : pointFacing(r, desired);
    const cue = this.#timeline.record(this.#contexts[r.slot]!, skill, to, 'dash', {
      facing,
      comboStep: options?.comboStep,
    });
    if (options?.runSpeedScale !== undefined) cue.recoveryUntil = this.tick + (duration ?? ticks);
    const attack = rule.attack;
    if (attack.kind === 'direct' && attack.on === 'dashEnd') cue.motionImpact = 'pending';
    const struck = dashContactAttack(attack) ? [] : undefined;
    r.dash = {
      skill,
      facing,
      from: { x: r.x, z: r.z },
      to,
      elapsed: 0,
      ticks: duration ?? ticks,
      target: options?.target,
      struck,
      aerialVolley,
      aerialFlightOnly,
      aerialGroundAnchored,
      aerialApexMetres: directionalDash?.aerialApexMetres,
      airSteering: directionalDash?.airSteering,
      takeoffHeight,
      sustainRun: options?.runSpeedScale === undefined ? undefined : true,
      steeredRun: options?.steered ? options.runSpeedScale : undefined,
      landingCueId: cue.motionImpact === 'pending' ? cue.id : undefined,
    };
  }
  /** Resolve a cast at the player's bearing while keeping the movement input for the next step. */
  castFacing(
    slot: number,
    skill: Skill,
    yaw: number,
    aim?: CombatPoint | CombatTarget | ShotDirection,
  ) {
    const combatant = this.#combatants[slot];
    if (!combatant || !Number.isFinite(yaw)) return false;
    const movementYaw = combatant.yaw;
    combatant.yaw = yaw;
    try {
      return this.cast(slot, skill, aim);
    } finally {
      combatant.yaw = movementYaw;
    }
  }
  /**
   * Cast `skill` now, or hold it when it is pressed a moment too early: while another skill is
   * still winding up, or just before its own cooldown ends. A held press casts at the end of the
   * tick it becomes possible on, with its aim checked again. Returns whether the press was taken.
   */
  cast(slot: number, skill: Skill, aim?: CombatPoint | CombatTarget | ShotDirection) {
    const r = this.#active(slot);
    if (!r || ![0, 1, 2, 3].includes(skill)) return false;
    const rule = this.#skill(r, skill);
    const window = secondsToTicks(CAST_BUFFER_SECONDS, this.tickRate);
    const pending = this.#timeline.pending(slot);
    const release =
      pending && typeof pending.cue.skill === 'number' ? (pending.cue.releaseTick ?? 0) : 0;
    let until: number | undefined;
    if (release > this.tick) {
      // Wait out a cast time; cut a long charge short unless it is about to release.
      const castTime =
        release - pending!.cue.tick <= secondsToTicks(CAST_TIME_SECONDS, this.tickRate);
      if (castTime || release - this.tick <= window) until = release + window;
    } else if (this.#recoveredAt[slot]! > this.tick) until = this.#recoveredAt[slot]! + window;
    else if (!canUseCombatSkill(r, skill, rule)) until = this.tick + window;
    if (
      until !== undefined &&
      canUseCombatSkill(r, skill, rule, window) &&
      castInput(rule, r, aim)
    ) {
      this.#bufferedCasts[slot] = { skill, aim, until };
      return true;
    }
    return this.#castNow(slot, skill, aim);
  }

  /** The press `slot` is holding until it can cast, if any. */
  bufferedCast(slot: number): BufferedCast | null {
    return this.#bufferedCasts[slot] ?? null;
  }

  #castBuffered() {
    for (const [slot, held] of this.#bufferedCasts.entries()) {
      if (!held) continue;
      const r = this.#combatants[slot]!;
      if (this.tick > held.until || r.respawn) {
        this.#bufferedCasts[slot] = null;
        continue;
      }
      // Wait while the previous throw is in the hand, its recovery holds, or the cooldown runs out.
      if (
        this.#timeline.pending(slot) ||
        this.#recoveredAt[slot]! > this.tick ||
        r.cooldowns[held.skill]
      )
        continue;
      this.#bufferedCasts[slot] = null;
      this.#castNow(slot, held.skill, held.aim);
    }
  }

  /**
   * Each combatant that regenerates regains a share of its health every second, raised by its gear
   * and by allies' auras, and multiplied once it has gone a while without damage. It rises quietly,
   * with no number or sound; the combatant's `resting` shows the faster rate. A dummy keeps its wounds.
   */
  #regenerate() {
    const changes = this.healthChanges;
    for (let i = changes.length - 1; i >= 0 && changes[i]!.tick === this.tick; i--) {
      const change = changes[i]!;
      if (typeof change.target === 'number' && (change.amount < 0 || (change.absorbed ?? 0) > 0))
        this.#hurtAt[change.target] = this.tick;
    }
    const regeneration = this.#regeneration;
    if (!regeneration) return;
    // Health a second: a share of the combatant's own full health, raised by its gear.
    const own = (r: Combatant, rule: Regeneration) =>
      ((r.stats.hp * rule.percentPerSecond) / 100) * (1 + (r.modifiers.regenPercent ?? 0) / 100);
    const rules = this.#combatants.map((r) =>
      r.respawn || r.trainingDummy || r.slot === this.#training?.dummySlot
        ? undefined
        : regeneration(r),
    );
    for (const r of this.#combatants) {
      const rule = rules[r.slot];
      r.resting = false;
      if (!rule || r.hp >= r.stats.hp) {
        this.#regenCarry[r.slot] = 0;
        continue;
      }
      let perSecond = own(r, rule);
      for (const ally of this.#combatants) {
        const aura = rules[ally.slot]?.aura;
        if (aura && ally !== r && ally.team === r.team && distance(ally, r) <= aura.radius)
          perSecond += aura.share * own(ally, rules[ally.slot]!);
      }
      const quiet = this.tick - this.#hurtAt[r.slot]!;
      r.resting = quiet >= secondsToTicks(rule.restAfterSeconds, this.tickRate);
      // A share each whole second since the last hit, as a regeneration stat ticks.
      if (quiet <= 0 || quiet % this.tickRate !== 0) continue;
      if (r.resting) perSecond *= rule.restMultiplier;
      // Whole HP only; the remainder waits for the next second.
      const earned = this.#regenCarry[r.slot]! + perSecond;
      const whole = Math.floor(earned + 1e-9);
      this.#regenCarry[r.slot] = Math.max(0, earned - whole);
      r.hp = Math.min(r.stats.hp, r.hp + whole);
    }
  }

  #castNow(slot: number, skill: Skill, aim?: CombatPoint | CombatTarget | ShotDirection) {
    const r = this.#active(slot);
    if (!r) return false;
    const rule = this.#skill(r, skill);
    if (!canUseCombatSkill(r, skill, rule) || this.#recoveredAt[slot]! > this.tick) return false;
    // A new press replaces anything still held.
    this.#bufferedCasts[slot] = null;
    const input = castInput(rule, r, aim);
    if (!input) return false;
    if (r.spin?.cancelCue) {
      r.spin.cancelCue.cancelledAt = this.tick;
      this.#timeline.clearAreaImpacts(slot, r.spin.skill, r.spin.cancelCue.tick);
      r.spin = null;
      return true;
    }
    // A throw still in the hand is not thrown again: the second cast would cancel the first. A
    // skill with no cooldown repeats as fast as its release, never faster.
    if (this.#timeline.pending(slot)?.cue.skill === skill) return false;
    const c = this.#contexts[slot]!;
    const { resolved, preview } = resolveSkill(
      c,
      this.#skillGeometry[slot]!,
      rule,
      skill,
      true,
      input.point,
      input.target,
      input.direction,
      false,
    );
    if (!resolved) return false;
    this.#lastAim[slot]!.remember(c, preview.kind, resolved);
    const hero = this.#heroes[slot]!;
    const spendRage = skill === 3 && !rule.noRageCost && !r.heroView.ultimateRecasts;
    const interrupted = this.#timeline.pending(slot);
    const finishingDash = !!r.dash && rule.kind === 'pulse' && rule.recastDuringDash;
    const landing = skill === 2 && !!r.heroView.escapeTicks;
    // Capture the player's aim before a blink, recoil or ground bound moves the caster.
    const facing = combatAimFacing(preview);
    const firstCue = this.#timeline.actions.length;
    const previousDash = r.dash;
    const override = hero.cast(c, resolved, rule);
    const cooldown =
      override === undefined ? c.skillCooldown(skill) : reducedSkillCooldown(override, r.modifiers);
    if (interrupted) {
      // Some follow-ups read the current facing before replacing the previous motion.
      this.#timeline.cancelSuperseded(slot, interrupted, this.tick);
    }
    this.#timeline.faceFrom(firstCue, facing, resolved.target);
    if (facing !== undefined && r.dash && r.dash !== previousDash) r.dash.facing = facing;
    if (spendRage && !this.#training) r.rage = 0;
    hero.events.onCast?.(c, skill);
    r.basic = Math.max(r.basic, skillRecoveryTicks(r.hero, skill, this.tickRate));
    if (!finishingDash && !landing) startSkillCooldown(r, skill, cooldown);
    if (rule.castRecoveryTicks)
      this.#recoveredAt[slot] =
        this.tick + authoredTicksAtRate(rule.castRecoveryTicks, this.tickRate);
    return true;
  }
  #impact(
    r: Combatant,
    skill: Skill,
    event: Exclude<AreaAttack['on'], 'cast'>,
    center: CombatPoint = r,
    target?: CombatTarget,
  ) {
    triggerAttack(
      this.#contexts[r.slot]!,
      skill,
      this.#skill(r, skill).attack,
      event,
      center,
      target,
    );
  }
  #finishDash(r: Combatant) {
    const dash = r.dash!;
    r.dash = null;
    if (dash.aerialVolley) this.placeOnGround(r);
    const center = { x: r.x, z: r.z };
    if (dash.landingCueId !== undefined) {
      const cue = this.#timeline.actions.find((action) => action.id === dash.landingCueId);
      if (cue) {
        cue.motionImpact = { point: center, tick: this.tick, height: combatantHeight(r) };
        const area = attackArea(this.#skill(r, dash.skill).attack);
        if (area) cue.footprint = { radius: areaRadius(area, this.#contexts[r.slot]!) };
      }
    }
    const firstCue = this.#timeline.actions.length;
    this.#heroes[r.slot]!.events.onDashEnd?.(this.#contexts[r.slot]!, center, dash.target);
    this.#timeline.faceFrom(firstCue, dash.facing ?? pointFacing(dash.from, dash.to));
    this.#impact(r, dash.skill, 'dashEnd', center, dash.target);
  }
  #recordLanding(r: Combatant, skill: Skill, point: CombatPoint, facing?: number) {
    const cue = this.#timeline.record(this.#contexts[r.slot]!, skill, point, 'ground', { facing });
    cue.motionImpact = { point: cue.to, tick: this.tick, height: 0 };
    return cue.to;
  }
  /**
   * Whether a body's feet are within an area's reach of `ground` (`areaHeightReach`): a body on a
   * ledge above or below, or jumping clear of it, is out of reach.
   */
  #withinHeight(point: CombatPoint, ground: number) {
    return (
      !('floor' in point) || Math.abs(feetHeight(point as Combatant) - ground) <= areaHeightReach
    );
  }
  #basicTarget(r: Combatant, target: DamageTarget, aimYaw?: number) {
    if (target === this.#objective?.id) {
      const point = this.#objective.sectorContact(r, this.tick, BASIC_HALF_ANGLE);
      return point ? this.#visibleObjective(r, point) : undefined;
    }
    const point = this.visibleTarget(r, target);
    return point && this.#sight.basicReaches(r, point, aimYaw) ? point : undefined;
  }
  #windupBasic(
    r: Combatant,
    point: CombatPoint,
    aim: Pick<CombatAction, 'facing' | 'trackedTarget'>,
    npc?: NpcBasicAttack,
  ) {
    const attack = this.#heroes[r.slot]!.events.onBasicAttack?.(this.#contexts[r.slot]!);
    r.basic = attack?.cooldown ?? r.stats.cooldown;
    // A haste on the attacker's numbers shortens the interval and quickens the swing with it.
    const haste = statEffectTotals(r, this.tick).attackSpeedPercent;
    if (haste > 0) r.basic = Math.max(1, Math.round(r.basic / (1 + haste / 100)));
    const basicSpeed =
      authoredTicksAtRate(heroDefinition(r.hero).stats.cooldown, this.tickRate) / r.basic;
    const delivery = !npc && heroDefinition(r.hero).basicDelivery;
    const contactSeconds = npc?.windupSeconds ?? basicContactSeconds(heroKit(r.hero), !!delivery);
    const contact = Math.max(
      1,
      Math.ceil(
        (contactSeconds * this.tickRate * (attack?.windupScale ?? 1)) / (npc ? 1 : basicSpeed),
      ),
    );
    const cue = this.#timeline.record(this.#contexts[r.slot]!, 'basic', point, undefined, {
      ...(!npc && basicSpeed !== 1 && { basicSpeed }),
      ...((delivery || npc?.projectile) && { projectile: true }),
      basicContactSeconds: contactSeconds,
      ...aim,
    });
    return { cue, contact, attackAmount: attack?.amount };
  }

  #directBasic(r: Combatant, { facing, slope, at }: DirectBasicAttack) {
    if (!Number.isFinite(facing) || (slope !== undefined && !Number.isFinite(slope))) return;
    const definition = heroDefinition(r.hero);
    const range = definition.basicReach(r, this.tick);
    const direction = { dx: Math.sin(facing), dz: Math.cos(facing), slope, ...(at && { at }) };
    const end = { x: r.x + direction.dx * range, z: r.z + direction.dz * range };
    const { cue, contact, attackAmount } = this.#windupBasic(r, end, { facing });
    this.#timeline.scheduleRelease(cue, this.tick, contact, () => {
      if (r.blindUntil > this.tick) return;
      const delivery = definition.basicDelivery;
      const damage = attackAmount ?? r.stats.basicAttack;
      if (delivery) {
        const height = feetHeight(r) + shotHeight;
        this.#basicProjectiles.launch(
          r,
          'basic',
          aimFromRelease(direction, r, height),
          {
            attack: {
              kind: 'projectile',
              flight: {
                reach: range,
                speed: delivery.speed,
                angles: [0],
                pierces: false,
                contact: { halfWidth: 0.45, halfDepth: 0.45, maxHeight: areaHeightReach },
              },
              hit: { powerScale: damage / Math.max(1, r.stats.basicAttack) },
            },
          },
          this.tick,
          this.tickRate,
          height,
        );
      } else {
        const combat = this.#contexts[r.slot]!;
        const targets = areaTargets(
          combat,
          { kind: 'sector', radius: range, halfAngle: BASIC_HALF_ANGLE, rearwardYaw: () => facing },
          r,
          range,
        );
        for (const target of targets) {
          const at = this.visibleTarget(r, target);
          if (at && this.#withinHeight(at, feetHeight(r))) this.#strike(r, target, damage);
        }
      }
    });
  }

  #autoAttack(r: Combatant, aimYaw?: number, npc?: NpcBasicAttack) {
    const definition = heroDefinition(r.hero);
    const reach = () => npc?.reach ?? definition.basicReach(r, this.tick);
    let nearest = reach();
    const targetAt = (id: DamageTarget) => {
      const combatant = npc && typeof id === 'number' ? this.#combatants[id] : undefined;
      if (npc && combatant && combatantHeight(combatant) > npc.targetHeight) return;
      const point = this.#basicTarget(r, id, aimYaw);
      // A blow in hand reaches no ledge above or below; a shot only needs to see it.
      if (
        point &&
        !npc?.projectile &&
        !definition.basicDelivery &&
        this.#ground.floorAt &&
        !this.#withinHeight(point, feetHeight(r))
      )
        return;
      return point;
    };
    let target: DamageTarget | undefined;
    let point: CombatPoint | undefined;
    const constructs = r.taunt
      ? []
      : this.#damageableDeployables(r.team).map((item) => item.targetId);
    const candidates = r.taunt
      ? [r.taunt.from]
      : constructs.length
        ? [...this.#targetSlots, ...constructs]
        : this.#targetSlots;
    for (const candidate of candidates) {
      const position = targetAt(candidate);
      if (!position) continue;
      const metres = distance(r, position);
      if (metres <= nearest) {
        nearest = metres;
        target = candidate;
        point = position;
      }
    }
    if (target === undefined || !point) return;
    const delivery = npc ? undefined : definition.basicDelivery;
    const { cue, contact, attackAmount } = this.#windupBasic(
      r,
      point,
      { trackedTarget: target },
      npc,
    );
    this.#timeline.scheduleRelease(cue, this.tick, contact, () => {
      const at = targetAt(target);
      if (!at || distance(r, at) > reach() || r.blindUntil > this.tick) return;
      if (npc?.projectile) {
        const direction = unitDirection(at.x - r.x, at.z - r.z) ?? {
          dx: Math.sin(r.yaw),
          dz: Math.cos(r.yaw),
        };
        const { speed, halfWidth } = npc.projectile;
        this.#basicProjectiles.launch(
          r,
          'basic',
          direction,
          {
            attack: {
              kind: 'projectile',
              flight: {
                reach: npc.reach,
                speed,
                angles: [0],
                pierces: false,
                contact: { halfWidth, halfDepth: halfWidth, maxHeight: npc.targetHeight },
              },
              hit: { powerScale: 1 },
            },
          },
          this.tick,
          this.tickRate,
          r.floor + shotHeight,
        );
        return;
      }
      const damage = attackAmount ?? r.stats.basicAttack;
      this.#deliverAt(
        r,
        target,
        'basic',
        delivery
          ? { ...delivery, origin: { x: r.x, z: r.z, height: 1 + combatantHeight(r) } }
          : { kind: 'instant' },
        (point) => this.#strike(r, target, damage, undefined, false, undefined, point),
      );
    });
  }
  #advanceMovement(previous: CombatSample) {
    for (const r of this.#combatants) {
      advanceSkillCooldowns(r);
      advanceDisplacement(r);
      if (r.respawn) {
        if (--r.respawn === 0) {
          r.hp = r.stats.hp;
          r[PAWN_JUMP_BEHAVIOR]?.reset?.(r);
          const spawn = this.#respawn.position(r.slot);
          r.x = spawn.x;
          r.z = spawn.z;
          this.placeOnGround(r);
          if (previous) previous[r.slot] = { x: r.x, z: r.z, height: 0, floor: r.floor };
          this.#heroes[r.slot]!.events.onRespawn?.(this.#contexts[r.slot]!);
          r.shield = 0;
          r.respawnInvulnerableUntil = this.tick + this.#respawn.protectionTicks(r.slot);
        }
        continue;
      }
      if (actionLocked(r)) {
        interruptTravel(r, controlHeld(r));
        this.#timeline.cancelRelease(r.slot, this.tick);
      }
      if (r.spinTicks && this.#contexts[r.slot]!.controlImmune()) r.slows.length = 0;
      r.resistingControl = !!this.#heroes[r.slot]!.events.resistsControl?.(r);
      const next = this.#ground.positionAfter(r, 1);
      r.appliedBrake = brakeAfter(r, 1);
      r.x = next.x;
      r.z = next.z;
      if (r.leap) r.leap = { ...r.leap, elapsed: r.leap.elapsed + 1 };
      advanceSilenceAndSlows(r);
      pruneStatEffects(r, this.tick);
      if (r.hasteTicks) r.hasteTicks--;
      const previousFeet = this.#ground.verticalContact ? feetHeight(r) : undefined;
      advanceAir(r);
      const ground = this.#ground.floorAt?.(r);
      if (ground !== undefined) {
        settleOnGround(
          r,
          ground,
          this.#ground.stepHeight ?? 0,
          previousFeet,
          this.#ground.verticalContact,
        );
        this.#footing(r);
      }
      if (r.shield) r.shield--;
      if (r.barrier && r.barrier.until <= this.tick) r.barrier = null;
      if (r.taunt && (r.taunt.until <= this.tick || this.#combatants[r.taunt.from]!.respawn))
        r.taunt = null;
      if (r.afflictions.length) this.#advanceAfflictions(r);
      this.#heroes[r.slot]!.events.onTimersAdvanced?.(this.#contexts[r.slot]!);
      if (r.basic) r.basic--;
    }
  }
  #advanceActions(previous: CombatSample, { guidedSlot, aimYaw, directPresses }: CombatInput) {
    // Everyone moves before checking range so combatant ordering cannot change who gets a hit.
    for (const r of this.#combatants) {
      const npc = this.#npcBasicAttack?.(r);
      const pressed = directPresses?.[r.slot];
      if (r.dash) {
        const dash = r.dash;
        if (dash.struck && previous) {
          const attack = dashContactAttack(this.#skill(r, dash.skill).attack);
          if (attack)
            strikeAlongDash(
              this.#contexts[r.slot]!,
              dash.skill,
              attack,
              dash.struck,
              previous,
              this.#targetSlots,
              this.#objective,
            );
        }
        if (++dash.elapsed === dash.ticks) this.#finishDash(r);
      } else if (r.leap?.elapsed === leapTravelTicks(this.tickRate)) {
        const { skill, from, to, rise } = r.leap;
        if (rise !== undefined) r.floor += rise;
        r.leap = null;
        // It comes down on the ground where it lands, this tick, not one later.
        this.placeOnGround(r);
        const center = this.#recordLanding(r, skill, r, pointFacing(from, to));
        this.#impact(r, skill, 'land', center);
      } else if (
        !r.trainingDummy &&
        (pressed || guidedSlot === undefined || r.slot === guidedSlot || npc) &&
        !r.respawn &&
        !isAirborne(r) &&
        !r.basic &&
        r.blindUntil <= this.tick &&
        !actionLocked(r) &&
        !r.spinTicks &&
        !this.#timeline.pending(r.slot)
      ) {
        if (pressed) this.#directBasic(r, pressed);
        else if (!npc && typeof aimYaw === 'object') this.#directBasic(r, aimYaw);
        else this.#autoAttack(r, typeof aimYaw === 'number' && !npc ? aimYaw : undefined, npc);
      }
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
    for (const r of this.#combatants) {
      const events = this.#heroes[r.slot]!.events;
      const combat = this.#contexts[r.slot]!;
      if (!r.respawn) events.onBeforeHits?.(combat);
      this.#targeted.advanceTimed(r.slot, this.tick);
    }
    if (!guided) this.beforeContacts();
  }
  #advanceProjectiles(previous: CombatSample) {
    if (!previous || (!this.projectiles.length && !this.basicProjectiles.length)) return;
    const targets = projectileTargets(
      // Shots pass an untargetable body; ally shots never touch allies anyway.
      this.combatants.filter((c) => !untargetable(c, this.tick)),
      previous,
      combatantHeight,
      this.#damageableDeployables(),
      this.#objective,
      !!this.#ground.floorAt,
      this.#projectileBody,
    );
    const wall =
      this.#ground.blockedAlong &&
      ((caster: number, from: CombatPoint, to: CombatPoint, height?: number, endHeight?: number) =>
        this.#ground.blockedAlong!(
          from,
          to,
          height ?? this.#combatants[caster]!.floor + shotHeight,
          endHeight,
        ));
    const teamOf = (slot: number) => this.#combatants[slot]!.team;
    if (this.projectiles.length)
      this.#projectiles.step(
        teamOf,
        this.tick,
        (slot, target, skill, hit) => {
          const c = this.#contexts[slot]!;
          if (
            isDeploymentTarget(target) ||
            !this.#heroes[slot]!.events.onProjectileContact?.(c, target, skill)
          )
            c.strike(target, hit, skill);
        },
        targets,
        (slot, skill, point, radius) =>
          this.#contexts[slot]!.recordAreaImpact(skill, point, radius),
        wall,
      );
    if (this.basicProjectiles.length)
      this.#basicProjectiles.step(
        teamOf,
        this.tick,
        (slot, target, _skill, hit) => {
          const caster = this.#combatants[slot]!;
          this.#strike(caster, target, caster.stats.basicAttack * hit.powerScale);
        },
        targets,
        undefined,
        wall,
      );
  }
  #advanceHomingShots() {
    this.#targeted.advanceHoming(this.tick, (shot, tick) => {
      const { target } = shot;
      if (target === this.#objective?.id)
        return {
          ...this.#objective.aimPoint(shot, tick),
          height: this.#objective.aimHeight(tick),
        };
      if (isDeploymentTarget(target)) {
        const item = this.#deployable(target);
        if (!item || !deployableActive(item, tick)) return null;
        const { x, z } = deployablePoint(item, shot);
        return { x, z, height: item.box ? (item.box.bottom + item.box.top) / 2 : 1 };
      }
      const combatant = typeof target === 'number' ? this.#combatants[target] : undefined;
      return combatant && !combatant.respawn
        ? { ...this.#ground.positionAfter(combatant, 0), height: combatantHeight(combatant) + 1 }
        : null;
    });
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
    this.#basicProjectiles.beginTick();
    const previous =
      this.projectiles.length ||
      this.basicProjectiles.length ||
      this.combatants.some((r) => r.dash?.struck)
        ? this.combatants.map((r) => ({
            x: r.x,
            z: r.z,
            height: combatantHeight(r),
            floor: r.floor,
          }))
        : null;
    this.#timeline.prune(this.tick, this.homingShots);
    return previous;
  }
  #finishCombatTick() {
    for (const r of this.#combatants) {
      if (r.respawn || actionLocked(r)) this.#timeline.cancelRelease(r.slot, this.tick);
      // The first rendered pose after a hit already belongs to the interrupted motion.
      if (controlHeld(r)) this.#interruptHeldCast(r);
      if (actionLocked(r)) interruptTravel(r, controlHeld(r));
      // A remembered target belongs to this life, even if the same slot later respawns.
      if (
        r.respawn ||
        (typeof r.lastStrike === 'number' && this.#combatants[r.lastStrike]!.respawn)
      )
        r.lastStrike = null;
      if (r.respawn || (r.lastWard !== null && this.#combatants[r.lastWard]!.respawn))
        r.lastWard = null;
      const events = this.#heroes[r.slot]!.events;
      events.deployment?.expire(this.tick);
      events.onTickEnd?.(this.#contexts[r.slot]!);
    }
  }
  /** Apply all players' manual triggers in one combat tick. */
  stepDirect(directPresses: readonly (DirectBasicAttack | undefined)[]) {
    if (!this.result) this.#combatTick.step({ guidedSlot: -1, directPresses });
  }
  step(guidedSlot?: number, aimYaw?: CombatInput['aimYaw']) {
    if (this.result) return;
    this.#combatTick.step({ guidedSlot, aimYaw });
  }
}

export type CombatView = Pick<
  CombatMatch,
  | 'actions'
  | 'areaImpacts'
  | 'endedProjectiles'
  | 'healthChanges'
  | 'healingFlights'
  | 'homingShots'
  | 'knockouts'
  | 'projectiles'
  | 'result'
  | 'combatants'
  | 'tick'
>;
