import { fromLegacyHealth } from '#game/combat/health-units.ts';
import {
  attackWindupTicks,
  dashContactAttack,
  isProjectileAttack,
  type ForcedMotion,
  type HitRule,
} from '#game/combat/attack-rule.ts';
import { CombatMatch, type CombatMatchOptions } from '#game/combat/combat-match.ts';
import { createCombatRoster } from '#game/combat/combat-roster.ts';
import {
  openSight,
  terrainGround,
  terrainSkillGeometry,
  type CombatTerrain,
} from '#game/combat/combat-terrain.ts';
import { activeSlow } from '#game/combat/crowd-control.ts';
import {
  combatAirMovementAt,
  combatantHeight,
  combatJumpApexMetres,
} from '#game/combat/combatant-height.ts';
import { deployableActive } from '#game/combat/deployables.ts';
import { CombatEffectKind } from '#game/combat/effect-kind.ts';
import { applyForcedMotion } from '#game/combat/movement/forced-motion.ts';
import { usesSteering } from '#game/combat/skills/skill-input.ts';
import { isDirectionalDash, type CombatSkillDefinition } from '#game/combat/skills/skill-rule.ts';
import { statEffectTotals } from '#game/combat/stat-effects.ts';
import {
  type CombatPoint,
  type Combatant,
  type HealthChange,
  type Skill,
} from '#game/combat/combat-state.ts';
import type { CombatLoadout, CombatModifiers } from '#game/combat/combat-loadout.ts';
import { heroCatalog, heroDefinition, loadHeroes } from '#game/heroes/hero-catalog.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { authoredCombatHz } from '#game/session/tick-time.ts';
import { combatAttackEffect } from '#content/combat/attack-effects.ts';
import { projectileReleaseTicks } from '#content/combat/attack-timing.ts';
import {
  heroSkillCooldown,
  heroSkillCooldownRanks,
  reducedSkillCooldown,
} from '#content/combat/hero-cooldowns.ts';
import {
  defenseGradeReduction,
  magicGradeReduction,
  heroDefensePercent,
  type DefenseGrade,
} from '#content/combat/hero-defenses.ts';
import { adjustedBasicStats } from '#content/combat/hero-stats.ts';

const SANDBOX_TICK_RATE = authoredCombatHz;
const DUMMY_HERO: HeroId = 'rend';
const DUMMY_HP = fromLegacyHealth(10_000);
const CASTER_SLOT = 0;
const ALLY_SLOT = 1;
const DUMMY_SLOT = 2;
const SANDBOX_BOUND = 60;
const MAX_MEASURE_TICKS = 18 * SANDBOX_TICK_RATE;
const IDLE_TAIL_TICKS = 42;
const CACHE_LIMIT = 128;

export type SkillMode = 'battle' | 'shield';

export interface MeasuredSkillEffects {
  readonly slow?: {
    readonly percent: number;
    readonly seconds: number;
    readonly stacking?: boolean;
  };
  readonly stunSeconds?: number;
  readonly silenceSeconds?: number;
  readonly confuseSeconds?: number;
  readonly blindSeconds?: number;
  readonly tauntSeconds?: number;
  readonly knockUpSeconds?: number;
  readonly forcedMotion?: 'push' | 'pull';
  readonly defenseBreak?: {
    readonly armor: number;
    readonly magicResistance: number;
    readonly seconds: number;
  };
  readonly healSelf?: number;
  readonly healAlly?: number;
  readonly barrier?: {
    readonly amount: number;
    readonly seconds: number;
    readonly target: 'self' | 'ally';
  };
  readonly controlImmunitySeconds?: number;
  readonly concealmentSeconds?: number;
  readonly hasteSeconds?: number;
  readonly damageDealtBuff?: { readonly percent: number; readonly seconds: number };
  readonly damageTakenReductionPercent?: number;
  /** Armor and magic resistance raised by a share of themselves while the form holds. */
  readonly defenseRaisePercent?: number;
  readonly phasedSeconds?: number;
}

export interface MeasuredSkill {
  readonly slot: Skill;
  readonly mode: SkillMode;
  readonly school: 'physical' | 'magic' | 'none';
  readonly rawHits: readonly number[];
  readonly rawTotal: number;
  readonly mitigatedHits: readonly number[];
  readonly mitigatedTotal: number;
  readonly hitCount: number;
  readonly projectileCount?: number;
  readonly repeatHitScale?: number;
  readonly pierceScale?: number;
  readonly pierces?: boolean;
  readonly piercesShield?: boolean;
  readonly recasts?: number;
  readonly objectiveDamageScale?: number;
  readonly cooldownSecondsByRank: readonly number[];
  readonly activeCooldownSeconds: number;
  readonly activeRank: number;
  readonly rangeMetres: number;
  readonly radiusMetres: number;
  readonly windupSeconds: number;
  readonly durationSeconds?: number;
  readonly effects: MeasuredSkillEffects;
}

export interface HeroSkillMeasurement {
  readonly hero: HeroId;
  readonly targetGrade: DefenseGrade;
  readonly skills: readonly MeasuredSkill[];
  readonly alternateSkills?: readonly MeasuredSkill[];
}

export interface MeasurementOptions {
  readonly modifiers?: CombatModifiers;
  readonly loadout?: CombatLoadout;
  readonly targetGrade?: DefenseGrade;
}

const openArenaTerrain: CombatTerrain = {
  move(point, yaw, magnitude, tickRate) {
    const distance = (5 * magnitude) / tickRate;
    return {
      x: Math.max(-SANDBOX_BOUND, Math.min(SANDBOX_BOUND, point.x + Math.sin(yaw) * distance)),
      z: Math.max(-SANDBOX_BOUND, Math.min(SANDBOX_BOUND, point.z + Math.cos(yaw) * distance)),
    };
  },
  bound(point) {
    return {
      x: Math.max(-SANDBOX_BOUND, Math.min(SANDBOX_BOUND, point.x)),
      z: Math.max(-SANDBOX_BOUND, Math.min(SANDBOX_BOUND, point.z)),
    };
  },
};

class MeasurementSandbox extends CombatMatch {
  readonly #options: CombatMatchOptions;
  constructor(options: CombatMatchOptions) {
    super(options);
    this.#options = options;
  }

  combatant(slot: number): Combatant {
    return this.#options.roster.combatants[slot]!;
  }

  events(slot: number) {
    return this.#options.roster.runtimes[slot]!.events;
  }

  /**
   * Strike a guarding hero so its guard answers. The first try is a hit from the field, which an
   * ice shield takes as magic; a counter that only answers blows gets a basic blow from `from`
   * next.
   */
  triggerGuard(targetSlot: number, from: number, attempt: number) {
    this.enqueueHit(
      attempt === 0
        ? {
            from: null,
            environmental: true,
            damageType: 'magic',
            target: targetSlot,
            amount: fromLegacyHealth(10),
          }
        : { from, target: targetSlot, amount: fromLegacyHealth(10) },
    );
  }
}

function ratingFromPercent(percent: number) {
  return (100 * percent) / (100 - percent);
}

function dummyModifiersForGrade(grade: DefenseGrade): CombatModifiers {
  const basePhysical = heroDefensePercent(DUMMY_HERO, 'physical');
  const baseMagic = heroDefensePercent(DUMMY_HERO, 'magic');
  return {
    armor: ratingFromPercent(defenseGradeReduction[grade]) - ratingFromPercent(basePhysical),
    magicResistance: ratingFromPercent(magicGradeReduction[grade]) - ratingFromPercent(baseMagic),
  };
}

function battleStatsFor(hero: HeroId, modifiers: CombatModifiers) {
  const base = heroDefinition(hero).stats;
  return {
    ...base,
    ...adjustedBasicStats(base, modifiers),
    power: base.power + (modifiers.power ?? 0),
  };
}

function createSandbox(
  hero: HeroId,
  modifiers: CombatModifiers,
  loadout: CombatLoadout,
  targetGrade: DefenseGrade,
  dummyPos: CombatPoint,
  allyPos: CombatPoint,
  onForcedMotion?: (motion: ForcedMotion) => void,
) {
  const casterDef = heroDefinition(hero);
  const dummyDef = heroDefinition(DUMMY_HERO);
  const casterStats = battleStatsFor(hero, modifiers);
  const dummyStats = { ...dummyDef.stats, hp: DUMMY_HP };
  const allyStats = { ...dummyDef.stats };
  const roster = createCombatRoster(
    [
      {
        hero,
        definition: casterDef,
        team: 0,
        position: { x: 0, z: 0 },
        stats: casterStats,
        rageLoadout: loadout,
        modifiers,
      },
      {
        hero: DUMMY_HERO,
        definition: dummyDef,
        team: 0,
        position: { ...allyPos },
        stats: allyStats,
        rageLoadout: {},
        modifiers: {},
      },
      {
        hero: DUMMY_HERO,
        definition: dummyDef,
        team: 1,
        position: { ...dummyPos },
        stats: dummyStats,
        rageLoadout: {},
        modifiers: dummyModifiersForGrade(targetGrade),
      },
    ],
    SANDBOX_TICK_RATE,
  );
  const geometry = terrainSkillGeometry(openArenaTerrain, SANDBOX_TICK_RATE);
  const sandbox = new MeasurementSandbox({
    roster,
    tickRate: SANDBOX_TICK_RATE,
    rulesVersion: 1,
    ground: terrainGround(openArenaTerrain),
    sight: openSight,
    skillGeometry: () => geometry,
    forward: () => 0,
    idleFacing: () => 0,
    hitRules: {
      knockoutVisibleTicks: 3 * SANDBOX_TICK_RATE,
      assistWindowTicks: 5 * SANDBOX_TICK_RATE,
      respawnTicks: () => 10 * SANDBOX_TICK_RATE,
      height: combatantHeight,
      forceMotion: (target, attacker, motion) => {
        if (target.slot === DUMMY_SLOT) onForcedMotion?.(motion);
        applyForcedMotion(target, attacker, motion, (p) => openArenaTerrain.bound(p));
      },
    },
    respawn: {
      position: () => ({ x: 0, z: 0 }),
      protectionTicks: () => 0,
    },
    training: { dummySlot: DUMMY_SLOT, lastDamage: 0, totalDamage: 0 },
  });
  const caster = sandbox.combatant(CASTER_SLOT);
  const ally = sandbox.combatant(ALLY_SLOT);
  const dummy = sandbox.combatant(DUMMY_SLOT);
  caster.rage = 100;
  caster.hp = Math.max(1, Math.floor(casterStats.hp * 0.4));
  caster.basic = 9999;
  ally.hp = Math.max(1, Math.floor(allyStats.hp * 0.4));
  ally.basic = 9999;
  dummy.trainingDummy = true;
  dummy.basic = 9999;
  return { sandbox, caster, ally, dummy };
}

function skillHitRule(rule: CombatSkillDefinition): HitRule | undefined {
  const { attack } = rule;
  switch (attack.kind) {
    case 'area':
    case 'direct':
    case 'dashPath':
    case 'projectile':
    case 'lockedProjectile':
    case 'homing':
      return attack.hit;
    case 'field':
      return (
        attack.hit ??
        (attack.pulse?.effect.kind === 'damageEnemies' ? attack.pulse.effect.hit : undefined)
      );
    case 'none':
      return attack.dashContact?.hit;
  }
}

function skillWindupSeconds(hero: HeroId, slot: Skill, rule: CombatSkillDefinition): number {
  const { attack } = rule;
  if ('windupTicks' in attack || 'windupSeconds' in attack) {
    const explicit = attackWindupTicks(attack, SANDBOX_TICK_RATE);
    if (explicit) return explicit / SANDBOX_TICK_RATE;
  }
  if (attack.kind === 'field' && attack.hitDelayTicks)
    return attack.hitDelayTicks / SANDBOX_TICK_RATE;
  const release = projectileReleaseTicks(hero, slot, SANDBOX_TICK_RATE);
  if (release) return release / SANDBOX_TICK_RATE;
  return 0;
}

function chooseDummyDistance(
  rule: CombatSkillDefinition,
  range: number,
  radius: number,
  shieldMode: boolean,
) {
  const { attack } = rule;
  if (rule.kind === 'direction' && 'aerialVolley' in rule && rule.aerialVolley) return 0;
  if (attack.kind === 'projectile') {
    // Multi-hit volleys with repeat-hit scaling measure full point-blank overlap.
    if (attack.flight.repeatHitScale !== undefined) return 0.6;
    return Math.min(Math.max(1.5, attack.flight.reach * 0.35), 4);
  }
  if (attack.kind === 'lockedProjectile') return Math.min(attack.flight.reach, 4);
  if (rule.kind === 'pulse' && rule.recastDuringDash) return rule.range;
  if (rule.kind === 'pulse' && attack.kind === 'none' && attack.dashContact && shieldMode) {
    return 1.5;
  }
  if (rule.kind === 'leap') return Math.min(rule.range, 3);
  if (rule.kind === 'field') return Math.min(rule.range, 4);
  if (rule.kind === 'target') return Math.min(rule.range, 4);
  if (isDirectionalDash(rule)) return Math.min(rule.range * 0.5, 2.5);
  if (radius > 0) return Math.min(Math.max(0.8, radius * 0.6), Math.max(0.8, radius - 0.25));
  return range > 0 ? Math.min(range * 0.5, 3) : 1.2;
}

function hasActiveWork(sandbox: MeasurementSandbox, caster: Combatant) {
  if (sandbox.projectiles.length > 0 || sandbox.homingShots.length > 0) return true;
  if (caster.spin || caster.dash || caster.leap || caster.jumping > 0) return true;
  if (caster.afflictions.length > 0) return true;
  const view = caster.heroView;
  if ((view.orbTicks ?? 0) > 0) return true;
  if ((view.escapeTicks ?? 0) > 0) return true;
  if ((view.rootedTicks ?? 0) > 0) return true;
  if ((view.trackingDagger ?? null) !== null) return true;
  if ((view.decoy ?? undefined) !== undefined) return true;
  if ((view.plantedTraps?.length ?? 0) > 0) return true;
  if ((view.poison ?? null) !== null || view.poisonArmed) return true;
  if ((view.phasedUntil ?? 0) > sandbox.tick) return true;
  if ((view.magneticFieldUntil ?? 0) > sandbox.tick) return true;
  if ((view.iceBladesUntil ?? 0) > sandbox.tick) return true;
  const deployment = sandbox.events(CASTER_SLOT).deployment;
  if (deployment?.items.some((item) => deployableActive(item, sandbox.tick))) return true;
  return false;
}

function runSkillPass(
  hero: HeroId,
  slot: Skill,
  modifiers: CombatModifiers,
  loadout: CombatLoadout,
  targetGrade: DefenseGrade,
  {
    shieldMode,
    allyTarget = false,
    primeFrostbite = false,
  }: { shieldMode: boolean; allyTarget?: boolean; primeFrostbite?: boolean },
) {
  // Inspect range/radius in a fresh sandbox first to pick an optimal dummy distance.
  const probe = createSandbox(
    hero,
    modifiers,
    loadout,
    targetGrade,
    { x: 0, z: 2 },
    { x: 20, z: 0 },
  );
  if (shieldMode) {
    probe.sandbox.cast(CASTER_SLOT, 3);
    probe.sandbox.step();
  }
  const probeRule = probe.sandbox.skillRule(CASTER_SLOT, slot);
  const { range: measuredRange, radius: measuredRadius } = probe.sandbox.skillRange(
    CASTER_SLOT,
    slot,
  );
  const dummyZ = chooseDummyDistance(probeRule, measuredRange, measuredRadius, shieldMode);
  const includeAllyClose =
    allyTarget ||
    (probeRule.kind === 'pulse' &&
      (probeRule.attack.kind === 'none' || probeRule.attack.kind === 'area')) ||
    probeRule.kind === 'field';
  // Keep ally far away for single-target chain/bounce skills unless the skill heals/shields allies.
  const allyPos: CombatPoint = allyTarget
    ? { x: 0, z: Math.min(Math.max(1.5, measuredRange * 0.4), 4) }
    : includeAllyClose &&
        (probeRule.attack.kind === 'field' ||
          combatAttackEffect(hero, slot, { shieldMode, allied: true }).visual === 'heal' ||
          combatAttackEffect(hero, slot, { shieldMode, allied: true }).visual === 'support')
      ? { x: 1, z: dummyZ > 0.1 ? dummyZ : 0.8 }
      : { x: 40, z: -40 };

  let recordingForcedMotion = false;
  const observedForcedMotions: ForcedMotion[] = [];
  const { sandbox, caster, ally, dummy } = createSandbox(
    hero,
    modifiers,
    loadout,
    targetGrade,
    { x: 0, z: dummyZ },
    allyPos,
    (motion) => {
      if (recordingForcedMotion) observedForcedMotions.push(motion);
    },
  );

  // Switch into shield stance if measuring alternate mode.
  if (shieldMode) {
    sandbox.cast(CASTER_SLOT, 3);
    sandbox.step();
    caster.barrier = null;
    caster.cooldowns[3] = 0;
  }

  const rule = sandbox.skillRule(CASTER_SLOT, slot);

  // Pre-conditions inferred strictly from generic skill & hero-view contracts.
  if (
    rule.kind === 'pulse' &&
    rule.attack.kind === 'none' &&
    rule.attack.areaCenter === 'deployment' &&
    rule.available &&
    !rule.available(caster)
  ) {
    const deploySlot = ([0, 1, 2] as const).find(
      (s) => sandbox.skillRule(CASTER_SLOT, s).kind === 'field',
    );
    if (deploySlot !== undefined) {
      sandbox.cast(CASTER_SLOT, deploySlot, { x: 0, z: Math.max(1, dummy.z - 1.2) });
      sandbox.step();
    }
  }

  if (primeFrostbite) {
    sandbox.cast(CASTER_SLOT, 0, DUMMY_SLOT);
    for (let i = 0; i < 45; i++) {
      caster.basic = 9999;
      sandbox.step();
      if ((caster.heroView.frostbiteUntil?.get(DUMMY_SLOT) ?? 0) > sandbox.tick) break;
    }
    dummy.hp = DUMMY_HP;
    dummy.slows.length = 0;
    dummy.stunned = 0;
    dummy.silenced = dummy.confused = 0;
    dummy.statEffects.length = 0;
    caster.cooldowns[slot] = 0;
  }

  if (rule.requiresJump) {
    sandbox.jump(CASTER_SLOT);
    sandbox.step();
  }

  // Record baseline changes before our cast so setup steps are ignored.
  const seen = new Set<HealthChange>(sandbox.healthChanges);
  const startDummyZ = dummy.z;
  const castTick = sandbox.tick;
  recordingForcedMotion = true;

  let castOk = false;
  if (allyTarget) {
    castOk = sandbox.cast(CASTER_SLOT, slot, ALLY_SLOT);
  } else if (usesSteering(rule) || rule.kind === 'pulse') {
    castOk = sandbox.cast(CASTER_SLOT, slot);
  } else if (rule.kind === 'ward') {
    castOk = sandbox.cast(CASTER_SLOT, slot, CASTER_SLOT);
  } else if (rule.kind === 'target') {
    castOk = sandbox.cast(CASTER_SLOT, slot, DUMMY_SLOT);
  } else if (rule.kind === 'field') {
    const point =
      rule.placement === 'walkable'
        ? { x: dummy.x, z: Math.max(1, dummy.z - 1.5) }
        : { x: dummy.x, z: dummy.z };
    castOk = sandbox.cast(CASTER_SLOT, slot, point);
  } else if (rule.kind === 'leap') {
    castOk = sandbox.cast(CASTER_SLOT, slot, { x: dummy.x, z: dummy.z });
  } else if (rule.kind === 'direction') {
    castOk = sandbox.cast(CASTER_SLOT, slot, { dx: 0, dz: 1 });
  }

  const rawHits: number[] = [];
  const mitigatedHits: number[] = [];
  let observedSchool: 'physical' | 'magic' | undefined;
  let healSelf = 0;
  let healAlly = 0;
  let maxStunTicks = 0;
  let maxSilenceTicks = 0;
  let maxConfuseTicks = 0;
  let maxBlindTicks = 0;
  let maxTauntTicks = 0;
  let maxKnockUpTicks = 0;
  let slowInfo: { percent: number; ticks: number; stacking?: boolean } | undefined;
  let defenseBreak: { armor: number; magicResistance: number; ticks: number } | undefined;
  let barrierInfo: { amount: number; ticks: number; target: 'self' | 'ally' } | undefined;
  let controlImmunityTicks = 0;
  let concealmentTicks = 0;
  let hasteTicks = 0;
  let attackBoostTicks = 0;
  let damageDealtBuffPercent = 0;
  let damageTakenReductionPercent = 0;
  let defenseRaisePercent = 0;
  let phasedTicks = 0;
  let maxRecasts = 0;
  let firstDamageTick: number | undefined;
  let lastActivityTick = castTick;
  let guardTriggers = 0;
  let sawPush = false;
  let sawPull = false;
  let sawActiveDurationTicks = 0;

  if (castOk) {
    // Check immediate post-cast state on castTick (before stepping).
    const immediateCheck = () => {
      if (caster.barrier && caster.barrier.amount > (barrierInfo?.amount ?? 0)) {
        barrierInfo = {
          amount: caster.barrier.amount,
          ticks: Math.max(0, caster.barrier.until - sandbox.tick),
          target: 'self',
        };
      }
      if (ally.barrier && ally.barrier.amount > (barrierInfo?.amount ?? 0)) {
        barrierInfo = {
          amount: ally.barrier.amount,
          ticks: Math.max(0, ally.barrier.until - sandbox.tick),
          target: 'ally',
        };
      }
      if (ally.controlGuardUntil > sandbox.tick)
        controlImmunityTicks = Math.max(
          controlImmunityTicks,
          ally.controlGuardUntil - sandbox.tick,
        );
      if (caster.controlGuardUntil > sandbox.tick)
        controlImmunityTicks = Math.max(
          controlImmunityTicks,
          caster.controlGuardUntil - sandbox.tick,
        );
      if (caster.hasteTicks > hasteTicks) hasteTicks = caster.hasteTicks;
      if (caster.heroView.concealedUntil && caster.heroView.concealedUntil > sandbox.tick)
        concealmentTicks = Math.max(
          concealmentTicks,
          caster.heroView.concealedUntil - sandbox.tick,
        );
      if (caster.heroView.attackBoostUntil && caster.heroView.attackBoostUntil > sandbox.tick)
        attackBoostTicks = Math.max(
          attackBoostTicks,
          caster.heroView.attackBoostUntil - sandbox.tick,
        );
      if (caster.heroView.phasedUntil && caster.heroView.phasedUntil > sandbox.tick)
        phasedTicks = Math.max(phasedTicks, caster.heroView.phasedUntil - sandbox.tick);
      const passive = sandbox.events(CASTER_SLOT).passiveStats?.({
        self: caster,
        tick: () => sandbox.tick,
        stats: caster.stats,
        opponentCount: () => 1,
        ally: (id: number) => (id === CASTER_SLOT ? caster : id === ALLY_SLOT ? ally : undefined),
      } as never);
      if ((passive?.damageDealtPercent ?? 0) > damageDealtBuffPercent)
        damageDealtBuffPercent = passive?.damageDealtPercent ?? 0;
      if ((passive?.damageTakenPercent ?? 0) < -damageTakenReductionPercent)
        damageTakenReductionPercent = -(passive?.damageTakenPercent ?? 0);
      defenseRaisePercent = Math.max(defenseRaisePercent, passive?.armorPercent ?? 0);
      if ((caster.heroView.ultimateRecasts ?? 0) > 0)
        maxRecasts = Math.max(maxRecasts, (caster.heroView.ultimateRecasts ?? 0) + 1);
      if (caster.spin)
        sawActiveDurationTicks = Math.max(sawActiveDurationTicks, caster.spin.duration);
      if ((caster.heroView.orbTicks ?? 0) > 0)
        sawActiveDurationTicks = Math.max(sawActiveDurationTicks, caster.heroView.orbTicks ?? 0);
      if ((caster.heroView.escapeDurationTicks ?? 0) > 0)
        sawActiveDurationTicks = Math.max(
          sawActiveDurationTicks,
          caster.heroView.escapeDurationTicks ?? 0,
        );
      if ((caster.heroView.magneticFieldUntil ?? 0) > sandbox.tick)
        sawActiveDurationTicks = Math.max(
          sawActiveDurationTicks,
          (caster.heroView.magneticFieldUntil ?? 0) - sandbox.tick,
        );
      if ((caster.heroView.empoweredUntil ?? 0) > sandbox.tick)
        sawActiveDurationTicks = Math.max(
          sawActiveDurationTicks,
          (caster.heroView.empoweredUntil ?? 0) - sandbox.tick,
        );
      if ((caster.heroView.controlImmunityTicks ?? 0) > 0)
        controlImmunityTicks = Math.max(
          controlImmunityTicks,
          caster.heroView.controlImmunityTicks ?? 0,
        );
      const deployment = sandbox.events(CASTER_SLOT).deployment;
      for (const item of deployment?.items ?? []) {
        sawActiveDurationTicks = Math.max(
          sawActiveDurationTicks,
          item.vitals.expiresAt - item.placed,
        );
      }
    };
    immediateCheck();

    let idleTicks = 0;
    for (let step = 0; step < MAX_MEASURE_TICKS; step++) {
      // Allow a single basic attack ONLY when a skill armed an on-basic effect (e.g., Kali W poison).
      if (caster.heroView.poisonArmed) {
        dummy.x = caster.x;
        dummy.z = caster.z + Math.min(1.5, caster.stats.reach * 0.6);
        caster.basic = 0;
      } else {
        caster.basic = 9999;
      }
      ally.basic = 9999;
      dummy.basic = 9999;

      // Trigger guard/counter skills on the tick after casting so counter damage/effects resolve.
      if (guardTriggers < 2 && (caster.heroView.guardUntil ?? 0) > sandbox.tick) {
        sandbox.triggerGuard(CASTER_SLOT, DUMMY_SLOT, guardTriggers++);
      }

      sandbox.step();
      immediateCheck();

      // Observe control immunity from hero rules (spin, orb, charge, etc.).
      if (sandbox.events(CASTER_SLOT).resistsControl?.(caster)) {
        controlImmunityTicks = Math.max(controlImmunityTicks, sandbox.tick - castTick);
      }

      // Collect newly recorded HealthChanges.
      let hadChange = false;
      for (const change of sandbox.healthChanges) {
        if (seen.has(change)) continue;
        seen.add(change);
        if (change.from !== CASTER_SLOT) continue;
        if (change.target === DUMMY_SLOT && change.amount < 0 && change.skill === slot) {
          const raw = Math.round(change.beforeDefense ?? -change.amount);
          const mitigated = -change.amount;
          rawHits.push(raw);
          mitigatedHits.push(mitigated);
          if (change.damageType) observedSchool ??= change.damageType;
          firstDamageTick ??= change.tick;
          lastActivityTick = sandbox.tick;
          hadChange = true;
        } else if (
          change.target === CASTER_SLOT &&
          change.amount > 0 &&
          (change.skill === slot || change.skill === undefined)
        ) {
          healSelf += change.amount;
          lastActivityTick = sandbox.tick;
          hadChange = true;
        } else if (
          change.target === ALLY_SLOT &&
          change.amount > 0 &&
          (change.skill === slot || change.skill === undefined)
        ) {
          healAlly += change.amount;
          lastActivityTick = sandbox.tick;
          hadChange = true;
        }
      }

      // Observe crowd control & stat effects on the enemy dummy.
      if (dummy.stunned > maxStunTicks) maxStunTicks = dummy.stunned;
      if (dummy.silenced > maxSilenceTicks) maxSilenceTicks = dummy.silenced;
      if (dummy.confused > maxConfuseTicks) maxConfuseTicks = dummy.confused;
      if (dummy.blindUntil > sandbox.tick)
        maxBlindTicks = Math.max(maxBlindTicks, dummy.blindUntil - sandbox.tick);
      if (dummy.taunt && dummy.taunt.until > sandbox.tick)
        maxTauntTicks = Math.max(maxTauntTicks, dummy.taunt.until - sandbox.tick);
      if (dummy.launchDuration > maxKnockUpTicks) maxKnockUpTicks = dummy.launchDuration;
      const slow = activeSlow(dummy);
      if (slow && (!slowInfo || slow.percent > slowInfo.percent || slow.ticks > slowInfo.ticks)) {
        slowInfo = {
          percent: slow.percent,
          ticks: slow.ticks,
          ...(dummy.slows.some((entry) => entry.stacking) && { stacking: true }),
        };
      }
      const statTotals = statEffectTotals(dummy, sandbox.tick);
      if (statTotals.armor < 0 || statTotals.magicResistance < 0) {
        const remaining = dummy.statEffects.reduce(
          (best, entry) => Math.max(best, entry.until - sandbox.tick),
          0,
        );
        if (!defenseBreak || remaining > defenseBreak.ticks) {
          defenseBreak = {
            armor: -statTotals.armor,
            magicResistance: -statTotals.magicResistance,
            ticks: remaining,
          };
        }
      }
      if (dummy.z - startDummyZ > 0.3) sawPush = true;
      if (startDummyZ - dummy.z > 0.3) sawPull = true;

      if (hadChange || hasActiveWork(sandbox, caster)) {
        idleTicks = 0;
        lastActivityTick = sandbox.tick;
      } else {
        idleTicks++;
        if (idleTicks >= IDLE_TAIL_TICKS && sandbox.tick - castTick >= IDLE_TAIL_TICKS) break;
      }
    }
  }

  // Extract static rule metadata without duplicating damage formulas.
  const hitRule = skillHitRule(rule);
  const flight = rule.attack.kind === 'projectile' ? rule.attack.flight : undefined;
  const pierceScale = isProjectileAttack(rule.attack) ? rule.attack.flight.pierceScale : undefined;
  const dashContact = dashContactAttack(rule.attack);
  const fieldPulse = rule.attack.kind === 'field' ? rule.attack.pulse : undefined;

  for (const motion of observedForcedMotions) {
    // A training dummy is not thrown, so the time in the air comes from the throw's height.
    if (motion.kind === CombatEffectKind.KnockUp) {
      const { ticks } = combatAirMovementAt(SANDBOX_TICK_RATE).launch(
        0,
        motion.apexMetres ?? combatJumpApexMetres,
      );
      maxKnockUpTicks = Math.max(maxKnockUpTicks, ticks);
    } else if (motion.kind === CombatEffectKind.Push) sawPush = true;
    else if (motion.kind === CombatEffectKind.Pull) sawPull = true;
  }

  let forcedMotion: 'push' | 'pull' | undefined;
  if (hitRule?.forcedMotion?.kind === CombatEffectKind.Push || sawPush) forcedMotion = 'push';
  else if (
    hitRule?.forcedMotion?.kind === CombatEffectKind.Pull ||
    (fieldPulse?.effect.kind === 'damageEnemies' && fieldPulse.effect.pullToCenter) ||
    fieldPulse?.attraction ||
    sawPull
  )
    forcedMotion = 'pull';

  const targetObjectiveBonus = sandbox
    .events(CASTER_SLOT)
    .targetDamage?.find((bonus) => bonus.target === 'objective' && bonus.hits !== 'basic');
  const explicitObjectiveScale =
    hitRule?.objectiveDamageScale ??
    (targetObjectiveBonus ? 1 + targetObjectiveBonus.percent / 100 : undefined);

  // Detect combo-slash recasts (e.g. Rildin Q sets heroView.slashes = 1 after first slash).
  if (maxRecasts === 0 && (caster.heroView.slashes ?? 0) > 0) {
    // Count how many consecutive recasts are permitted in this window by actually recasting in-sim.
    let count = 1;
    while (count < 8) {
      caster.cooldowns[slot] = 0;
      const before = caster.heroView.slashes ?? 0;
      if (!sandbox.cast(CASTER_SLOT, slot)) break;
      count++;
      if ((caster.heroView.slashes ?? 0) === 0 || (caster.heroView.slashes ?? 0) <= before) break;
    }
    if (count > 1) maxRecasts = count;
  }

  const effectMeta = combatAttackEffect(hero, slot, { shieldMode });
  const school: 'physical' | 'magic' | 'none' =
    observedSchool ??
    (rawHits.length > 0
      ? effectMeta.damage === 'magic'
        ? 'magic'
        : 'physical'
      : effectMeta.damage === 'magic' || effectMeta.damage === 'physical'
        ? effectMeta.damage
        : 'none');

  const baseCooldowns = heroSkillCooldownRanks(hero, slot, rule.cooldownTicks, SANDBOX_TICK_RATE);
  const rank = slot === 3 ? 1 : (loadout.ranks?.[slot] ?? 1);
  const rawCooldownTicks = heroSkillCooldown(
    hero,
    slot,
    rule.cooldownTicks,
    rank,
    SANDBOX_TICK_RATE,
  );
  const effectiveCooldownTicks = reducedSkillCooldown(rawCooldownTicks, modifiers);

  const durationSeconds =
    sawActiveDurationTicks > 0
      ? sawActiveDurationTicks / SANDBOX_TICK_RATE
      : fieldPulse && fieldPulse.count > 1
        ? ((fieldPulse.firstTicks ?? fieldPulse.intervalTicks) +
            (fieldPulse.count - 1) * fieldPulse.intervalTicks) /
          SANDBOX_TICK_RATE
        : firstDamageTick !== undefined && rawHits.length > 1 && lastActivityTick > firstDamageTick
          ? (lastActivityTick - firstDamageTick) / SANDBOX_TICK_RATE
          : undefined;

  const splashRadius =
    rule.attack.kind === 'homing' && rule.attack.splash
      ? typeof rule.attack.splash.area.radius === 'number'
        ? rule.attack.splash.area.radius
        : 0
      : 0;
  const radiusMetres = measuredRadius || splashRadius || (dashContact ? dashContact.halfWidth : 0);

  const effects: MeasuredSkillEffects = {
    ...(slowInfo && {
      slow: {
        percent: slowInfo.percent,
        seconds: slowInfo.ticks / SANDBOX_TICK_RATE,
        ...(slowInfo.stacking && { stacking: true }),
      },
    }),
    ...(maxStunTicks > 0 && { stunSeconds: maxStunTicks / SANDBOX_TICK_RATE }),
    ...(maxSilenceTicks > 0 && { silenceSeconds: maxSilenceTicks / SANDBOX_TICK_RATE }),
    ...(maxConfuseTicks > 0 && { confuseSeconds: maxConfuseTicks / SANDBOX_TICK_RATE }),
    ...(maxBlindTicks > 0 && { blindSeconds: maxBlindTicks / SANDBOX_TICK_RATE }),
    ...(maxTauntTicks > 0 && { tauntSeconds: maxTauntTicks / SANDBOX_TICK_RATE }),
    ...(maxKnockUpTicks > 0 && { knockUpSeconds: maxKnockUpTicks / SANDBOX_TICK_RATE }),
    ...(forcedMotion && { forcedMotion }),
    ...(defenseBreak && {
      defenseBreak: {
        armor: defenseBreak.armor,
        magicResistance: defenseBreak.magicResistance,
        seconds: defenseBreak.ticks / SANDBOX_TICK_RATE,
      },
    }),
    ...(healSelf > 0 && { healSelf }),
    ...(healAlly > 0 && { healAlly }),
    ...(barrierInfo && {
      barrier: {
        amount: barrierInfo.amount,
        seconds: barrierInfo.ticks / SANDBOX_TICK_RATE,
        target: barrierInfo.target,
      },
    }),
    ...(controlImmunityTicks > 0 && {
      controlImmunitySeconds: controlImmunityTicks / SANDBOX_TICK_RATE,
    }),
    ...(concealmentTicks > 0 && { concealmentSeconds: concealmentTicks / SANDBOX_TICK_RATE }),
    ...(hasteTicks > 0 && { hasteSeconds: hasteTicks / SANDBOX_TICK_RATE }),
    ...(attackBoostTicks > 0 && {
      damageDealtBuff: {
        percent: damageDealtBuffPercent || 30,
        seconds: attackBoostTicks / SANDBOX_TICK_RATE,
      },
    }),
    ...(!shieldMode &&
      slot === 3 &&
      damageTakenReductionPercent > 0 && {
        damageTakenReductionPercent,
      }),
    ...(!shieldMode && slot === 3 && defenseRaisePercent > 0 && { defenseRaisePercent }),
    ...(phasedTicks > 0 && { phasedSeconds: phasedTicks / SANDBOX_TICK_RATE }),
  };

  return {
    measured: {
      slot,
      mode: shieldMode ? 'shield' : 'battle',
      school,
      rawHits,
      rawTotal: rawHits.reduce((sum, n) => sum + n, 0),
      mitigatedHits,
      mitigatedTotal: mitigatedHits.reduce((sum, n) => sum + n, 0),
      hitCount: rawHits.length,
      ...(flight && flight.angles.length > 1 && { projectileCount: flight.angles.length }),
      ...(flight?.repeatHitScale !== undefined && { repeatHitScale: flight.repeatHitScale }),
      ...(pierceScale !== undefined && { pierceScale }),
      ...(flight?.pierces && { pierces: true }),
      ...(hitRule?.piercesShield && { piercesShield: true }),
      ...(maxRecasts > 1 && { recasts: maxRecasts }),
      ...(explicitObjectiveScale !== undefined &&
        explicitObjectiveScale !== 1 && { objectiveDamageScale: explicitObjectiveScale }),
      cooldownSecondsByRank: baseCooldowns,
      activeCooldownSeconds: effectiveCooldownTicks / SANDBOX_TICK_RATE,
      activeRank: rank,
      rangeMetres: measuredRange,
      radiusMetres,
      windupSeconds: skillWindupSeconds(hero, slot, rule),
      ...(durationSeconds !== undefined && { durationSeconds }),
      effects,
    } satisfies MeasuredSkill,
    rule,
    hasFrostbiteView: caster.heroView.frostbiteUntil !== undefined,
    hasShieldMode: caster.heroView.shieldMode !== undefined,
  };
}

function measureSlot(
  hero: HeroId,
  slot: Skill,
  modifiers: CombatModifiers,
  loadout: CombatLoadout,
  targetGrade: DefenseGrade,
  shieldMode: boolean,
): { skill: MeasuredSkill; hasShieldMode: boolean } {
  let result = runSkillPass(hero, slot, modifiers, loadout, targetGrade, { shieldMode });

  // Target skills that only strike a frostbitten target (detected generically via heroView.frostbiteUntil).
  if (
    result.measured.hitCount === 0 &&
    result.rule.kind === 'target' &&
    result.rule.attack.kind === 'none' &&
    result.hasFrostbiteView
  ) {
    result = runSkillPass(hero, slot, modifiers, loadout, targetGrade, {
      shieldMode,
      primeFrostbite: true,
    });
  }

  // Dual target skills (enemy OR ally) also measure the ally heal/barrier/guard pass.
  if (result.rule.kind === 'target' && result.rule.allowAlly && result.rule.allyEffect) {
    const allyPass = runSkillPass(hero, slot, modifiers, loadout, targetGrade, {
      shieldMode,
      allyTarget: true,
    });
    const mergedEffects: MeasuredSkillEffects = {
      ...result.measured.effects,
      ...(allyPass.measured.effects.healAlly !== undefined && {
        healAlly: allyPass.measured.effects.healAlly,
      }),
      ...(allyPass.measured.effects.barrier && { barrier: allyPass.measured.effects.barrier }),
      ...(allyPass.measured.effects.controlImmunitySeconds !== undefined && {
        controlImmunitySeconds: allyPass.measured.effects.controlImmunitySeconds,
      }),
    };
    return {
      skill: { ...result.measured, effects: mergedEffects },
      hasShieldMode: result.hasShieldMode,
    };
  }

  return { skill: result.measured, hasShieldMode: result.hasShieldMode };
}

const cache = new Map<string, HeroSkillMeasurement>();

function cacheKey(
  hero: HeroId,
  targetGrade: DefenseGrade,
  modifiers: CombatModifiers,
  loadout: CombatLoadout,
) {
  return `${hero}|${targetGrade}|${JSON.stringify(modifiers)}|${JSON.stringify(loadout)}`;
}

export function clearSkillMeasurementCache() {
  cache.clear();
}

/**
 * Measure all skills of `hero` by running the real `CombatMatch` headlessly against a training
 * dummy. Deterministic and cached per hero, target defense grade, modifiers, and loadout.
 * Requires `hero` and `rend` definitions to be loaded (`loadHeroes`).
 */
export function measureHeroSkills(
  hero: HeroId,
  { modifiers = {}, loadout = {}, targetGrade = 3 }: MeasurementOptions = {},
): HeroSkillMeasurement {
  const key = cacheKey(hero, targetGrade, modifiers, loadout);
  const cached = cache.get(key);
  if (cached) return cached;

  const slots: readonly Skill[] = [0, 1, 2, 3];
  const skills: MeasuredSkill[] = [];
  let hasShieldMode = false;
  for (const slot of slots) {
    const result = measureSlot(hero, slot, modifiers, loadout, targetGrade, false);
    skills.push(result.skill);
    if (result.hasShieldMode) hasShieldMode = true;
  }

  let alternateSkills: MeasuredSkill[] | undefined;
  if (hasShieldMode) {
    alternateSkills = slots.map(
      (slot) => measureSlot(hero, slot, modifiers, loadout, targetGrade, true).skill,
    );
  }

  const measurement: HeroSkillMeasurement = {
    hero,
    targetGrade,
    skills,
    ...(alternateSkills && { alternateSkills }),
  };

  if (cache.size >= CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, measurement);
  return measurement;
}

/** Ensure the hero and dummy definitions are loaded, then run `measureHeroSkills`. */
export async function loadAndMeasureHeroSkills(
  hero: HeroId,
  options: MeasurementOptions = {},
): Promise<HeroSkillMeasurement> {
  if (!heroCatalog[hero] || !heroCatalog[DUMMY_HERO]) {
    await loadHeroes([hero, DUMMY_HERO]);
  }
  return measureHeroSkills(hero, options);
}
