import {
  mapTerrain,
  terrainGround,
  terrainSight,
  terrainSkillGeometry,
} from '../combat/combat-terrain.ts';
import type { TerrainQuery } from '../terrain/terrain.ts';
import { createFlowField, type FlowField } from '../terrain/flow-field.ts';
import type { VisionRules } from '../vision/vision.ts';
import { buildTerrain } from '../terrain/build-terrain.ts';
import { provingGround } from '#content/terrain/proving-ground.ts';
import { combatActionFacing, activeCombatAction } from '../combat/combat-facing.ts';
import { heroDefinition, loadHeroes } from '../heroes/hero-catalog.ts';
import type { HeroId } from '../heroes/hero-id.ts';
import { CombatMatch, type CombatView } from '../combat/combat-match.ts';
import { createCombatRoster } from '../combat/combat-roster.ts';
import type { CombatantView, CombatTarget, Skill, Team } from '../combat/combat-state.ts';
import { feetHeight } from '../combat/combat-floor.ts';
import { combatantHeight } from '../combat/combatant-height.ts';
import { canUseCombatSkill } from '../combat/skill-availability.ts';
import { canPressJump, hasAirJump } from '../combat/air-movement.ts';
import { applyForcedMotion } from '../combat/forced-motion.ts';
import { RAID_RULES_VERSION } from '../raid/raid-version.ts';
import { usesSteering } from '../combat/skill-input.ts';
import {
  boundSurvivalPoint,
  moveSurvivor,
  SURVIVAL_MOVE_SPEED,
  SURVIVAL_TICK_RATE,
  type SurvivalPosition,
} from './field-movement.ts';
import { secondsToTicks } from '../session/tick-time.ts';
import { slime, steerSlime } from '../monsters/slime.ts';
import { slimeEncounter, slimeSpawn } from './slime-encounter.ts';
import { monsterKinds, type MonsterKindId } from '../monsters/monster-kinds.ts';
import { survivalStageOne } from '#content/survivors/survival-stage.ts';
import { SURVIVAL_DORMANT_TICKS, SurvivalMatch } from './run/survival-match.ts';
import { SurvivalRun } from './run/survival-run.ts';
import type { SurvivalPool } from './run/survival-round.ts';
import {
  survivalSkills,
  type PracticeEncounter,
  type PracticeInput,
  type PracticeSession,
  type PracticeSnapshot,
} from './practice-session.ts';

/** The open field. `speedOf` scales how fast a body moves, such as the player's stride augment. */
const fieldTerrain = (speedOf: (body: SurvivalPosition) => number) => ({
  bound: boundSurvivalPoint,
  move: (point: SurvivalPosition, yaw: number, magnitude: number, tickRate: number) =>
    moveSurvivor(
      point,
      { x: Math.sin(yaw), z: Math.cos(yaw) },
      magnitude * speedOf(point),
      tickRate,
    ),
});
/** How far the player sees on a practice field with its fog on. */
const practiceVision: VisionRules = { radius: 14 };
/** Dummies on the proving ground: on the floor, on each ledge, behind a wall, in the passage. */
const terrainTargets = [
  { x: 3, z: -12 },
  { x: -18, z: 8 },
  { x: -6, z: 8 },
  { x: 8, z: 15 },
  { x: 0, z: 24 },
  { x: 15.5, z: -9 },
];
const targets = [
  { x: 0, z: 2.25 },
  { x: 0, z: 6 },
  { x: 5, z: 6 },
  { x: -5, z: 7 },
  { x: 6, z: -4 },
  { x: -6, z: -5 },
  { x: 12, z: 2 },
];

export async function createHeroPractice(
  hero: HeroId,
  encounter: PracticeEncounter = 'practice',
  seed = 1,
) {
  await loadHeroes([hero, 'rend']);
  return new HeroPractice(hero, encounter, seed);
}

/** The reserved monster slots of a run, in slot order after the player. */
function reserveOf(pool: SurvivalPool) {
  return (Object.entries(pool) as [MonsterKindId, number][]).flatMap(([kind, count]) =>
    Array.from({ length: count }, () => kind),
  );
}

export class HeroPractice implements PracticeSession {
  readonly match: CombatMatch;
  readonly definition;
  readonly encounter: PracticeEncounter;
  /** The rounds, levels and monsters of a run. Absent on the practice fields. */
  readonly run: SurvivalRun | undefined;
  /** The ground with height and obstacles the field stands on. Absent on the flat field. */
  readonly terrain: TerrainQuery | undefined;
  readonly #field?: FlowField;
  /**
   * The fog of war a practice field offers: how far the player's side would see. A run offers
   * none yet. Absent where there is nothing to switch.
   */
  readonly fieldVision: VisionRules | undefined;
  /** The fog shown now: `fieldVision` while it is switched on, else nothing. Off at the start. */
  vision: VisionRules | undefined;
  damage = 0;

  /**
   * `map`: ground with height and obstacles to practise on instead of the flat field. Bodies
   * spawn where they are placed and keep off walls by half a metre.
   */
  constructor(
    hero: HeroId,
    encounter: PracticeEncounter = 'practice',
    seed = 1,
    map?: TerrainQuery,
  ) {
    this.encounter = encounter;
    this.definition = heroDefinition(hero);
    const proving = encounter === 'terrain';
    const ground = proving ? buildTerrain(provingGround) : map;
    this.terrain = ground;
    const radius = 0.5;
    if (ground && (encounter === 'slime' || encounter === 'run'))
      this.#field = createFlowField(ground, { radius });
    // The practice fields can show a fog, switched on from the field; a run keeps none for now.
    this.fieldVision = encounter === 'run' ? undefined : practiceVision;
    this.vision = undefined;
    const tickRate = SURVIVAL_TICK_RATE;
    const running = encounter === 'run';
    const stage = survivalStageOne;
    const reserve = running ? reserveOf(stage.pool) : [];
    const kindOf = (slot: number) => (slot ? reserve[slot - 1] : undefined);
    const enemies = running
      ? reserve.map(() => ({ x: 0, z: 0 }))
      : encounter === 'slime'
        ? [slimeSpawn({ x: 0, z: 0 })]
        : proving
          ? terrainTargets
          : targets;
    const start = proving ? provingGround.spawn : { x: 0, z: 0 };
    const roster = createCombatRoster(
      [hero, ...enemies.map(() => 'rend' as const)].map((id, slot) => {
        const definition = heroDefinition(id);
        const team: Team = slot ? 1 : 0;
        return {
          hero: id,
          definition,
          team,
          position: enemies[slot - 1] ?? start,
          stats: kindOf(slot)
            ? {
                ...definition.stats,
                hp: monsterKinds[kindOf(slot)!].hp,
                basicAttack: monsterKinds[kindOf(slot)!].damage,
                cooldown: secondsToTicks(monsterKinds[kindOf(slot)!].cycleSeconds, tickRate),
              }
            : slot && encounter === 'slime'
              ? {
                  ...definition.stats,
                  hp: slime.hp,
                  basicAttack: slime.damage,
                  cooldown: secondsToTicks(slime.cycleSeconds, tickRate),
                }
              : definition.stats,
          runLimitX: Infinity,
          modifiers: {},
          rageLoadout: {},
        };
      }),
      tickRate,
    );
    // The practice fields start with the ultimate ready; a run earns it.
    if (!running) roster.runners[0]!.rage = 100;
    if (encounter === 'practice' || proving)
      for (const runner of roster.runners.slice(1)) runner.trainingDummy = true;
    let run: SurvivalRun | undefined;
    const speedOf = (body: SurvivalPosition) =>
      run && 'slot' in body && body.slot === 0 ? 1 + run.moveSpeedPercent / 100 : 1;
    const terrain = ground
      ? mapTerrain(ground, { speed: SURVIVAL_MOVE_SPEED, speedOf, radius })
      : fieldTerrain(speedOf);
    const skillGeometry = terrainSkillGeometry(terrain, tickRate);
    this.match = new (running ? SurvivalMatch : CombatMatch)({
      roster,
      ground: terrainGround(terrain),
      sight: terrainSight(terrain),
      skillGeometry: () => skillGeometry,
      tickRate,
      rulesVersion: RAID_RULES_VERSION,
      training:
        encounter === 'practice' || proving
          ? { dummySlot: 1, lastDamage: 0, totalDamage: 0 }
          : undefined,
      npcBasicAttack: running
        ? (runner) => {
            const kind = kindOf(runner.slot);
            return kind && monsterKinds[kind];
          }
        : encounter === 'slime'
          ? (runner) => (runner.slot ? slime : undefined)
          : undefined,
      hitRules: {
        knockoutVisibleTicks: 4 * tickRate,
        assistWindowTicks: 5 * tickRate,
        // In a run nobody comes back by themselves: the run summons monsters, and a fallen
        // player ends it.
        respawnTicks: (deaths, victim) =>
          running
            ? SURVIVAL_DORMANT_TICKS
            : encounter === 'slime'
              ? secondsToTicks(victim.slot ? slimeEncounter.respawnSeconds : 2, tickRate)
              : Math.min(35, 10 + 5 * Math.max(0, deaths - 1)) * tickRate,
        height: combatantHeight,
        // A crowd biting the player at once lands one bite every 0.27 s.
        ...(running && {
          basicHitGuardTicks: (victim: { slot: number }) =>
            victim.slot === 0 ? secondsToTicks(0.27, tickRate) : 0,
        }),
        forceMotion: (runner, attacker, motion) =>
          applyForcedMotion(runner, attacker, motion, terrain.bound),
      },
      respawn: {
        position: (slot) =>
          running
            ? (run?.spawnPoint(slot) ?? { x: 0, z: 0 })
            : encounter === 'slime' && slot
              ? slimeSpawn(roster.runners[0]!)
              : (enemies[slot - 1] ?? { x: 0, z: 0 }),
        protectionTicks: (slot) => (slot === 0 ? secondsToTicks(1.5, tickRate) : 0),
      },
    });
    if (this.match instanceof SurvivalMatch)
      run = new SurvivalRun(
        this.match,
        0,
        stage,
        reserve.map((kind, index) => ({ slot: index + 1, kind })),
        seed,
        this.definition.powers,
        this.#field,
      );
    this.run = run;
  }

  get runner() {
    return this.match.runners[0]!;
  }
  get hero() {
    return this.runner.hero;
  }
  get playerSlot() {
    return this.runner.slot;
  }
  get position() {
    const { x, z } = this.runner;
    return { x, z };
  }
  /** Height of the hero's feet: the ground it stands on and its jump. */
  get height() {
    return feetHeight(this.runner);
  }
  get tick() {
    return this.match.tick;
  }
  get tickRate() {
    return this.match.tickRate;
  }
  get rulesVersion() {
    return this.match.rulesVersion;
  }
  get combatView(): CombatView & Pick<CombatMatch, 'basicProjectiles'> {
    return this.match;
  }
  positionAfter(runner: CombatantView, ticks: number) {
    return this.match.positionAfter(runner, ticks);
  }
  actionTargetPoint(slot: number, target: CombatTarget) {
    return this.match.actionTargetPoint(slot, target);
  }
  get action() {
    return activeCombatAction(this.match.actions, 0, this.tick);
  }
  get facing() {
    return combatActionFacing(this.runner, this.action) ?? this.runner.yaw;
  }

  skillRange(slot: Skill) {
    return this.match.skillRange(this.runner.slot, slot).range;
  }

  previewSkill(slot: Skill, point: SurvivalPosition | null, target?: number) {
    return this.match.previewSkill(this.runner.slot, slot, point, target);
  }

  previewRepeat(slot: Skill) {
    return this.match.previewRepeat(this.runner.slot, slot);
  }

  canUseSkill(slot: Skill) {
    return canUseCombatSkill(this.runner, slot, this.match.skillRule(0, slot));
  }

  get usesJet() {
    return this.runner.jetFuel !== undefined;
  }

  /** Release held thrust even when a paused host cannot step. */
  releaseControls() {
    if (this.usesJet) this.match.jump(this.runner.slot, false);
  }

  readHud() {
    const runner = this.runner;
    return {
      hp: runner.hp,
      maxHp: runner.stats.hp,
      kills: runner.kills,
      respawnTicks: runner.respawn,
      shieldMode: runner.heroView.shieldMode,
      canJump: canPressJump(runner),
      airJump: hasAirJump(runner),
      skills: survivalSkills.map((_, index) => {
        const slot = index as Skill;
        return {
          cooldown: runner.cooldowns[slot]!,
          duration: runner.cooldownDurations[slot]!,
          available: this.canUseSkill(slot),
        };
      }),
    };
  }

  /** Copy tick data for engine hosts. The Babylon effects view consumes a richer in-process view. */
  readSnapshot(): PracticeSnapshot {
    const { healthChanges, runners, tick } = this.combatView;
    const { action } = this;
    return {
      tick,
      runners: runners.map(({ x, z, hp, kills, cooldowns }) => ({
        x,
        z,
        hp,
        kills,
        cooldowns: [...cooldowns],
      })),
      height: this.height,
      damage: this.damage,
      action: action && {
        id: action.id,
        skill: action.skill,
        tick: action.tick,
        releaseTick: action.releaseTick,
        target: action.trackedTarget,
      },
      hits: healthChanges
        .filter((change) => change.tick === tick)
        .map(({ from, target, amount, skill }) => ({ from, target, amount, skill })),
    };
  }

  step(input: PracticeInput) {
    const run = this.run;
    // A finished run stands still: nothing more is counted.
    if (run?.outcome) return;
    if (run && input.choose !== undefined) run.choose(input.choose);
    // The run waits, untouched, while the player picks an augment.
    if (run?.choices) return;
    const { x, z } = input.move;
    const magnitude = Math.min(1, Math.hypot(x, z));
    this.match.applyMovement(0, {
      side: magnitude,
      brake: 0,
      yaw: magnitude ? Math.atan2(x, z) : this.runner.yaw,
      steeringStrength: magnitude,
    });
    if (input.jump === 'release') this.match.jump(0, false);
    else if (input.jump) this.match.jump(0, input.jump === 'hold' ? true : undefined);
    if (input.skill) {
      const slot = survivalSkills.indexOf(input.skill) as Skill;
      const rule = this.match.skillRule(0, slot);
      const point = input.target;
      if (input.repeat) this.match.repeatCast(0, slot);
      else if (rule.kind === 'pulse' || usesSteering(rule)) this.match.cast(0, slot);
      else if (rule.kind === 'target' || rule.kind === 'ward') {
        if (input.skillTarget !== undefined) this.match.cast(0, slot, input.skillTarget);
      } else if (point) {
        this.match.cast(
          0,
          slot,
          rule.kind === 'direction'
            ? { dx: point.x - this.runner.x, dz: point.z - this.runner.z }
            : point,
        );
      }
    }
    const aim =
      input.aim ??
      (input.target && {
        x: input.target.x - this.runner.x,
        z: input.target.z - this.runner.z,
      });
    const yaw = input.shoot && aim ? Math.atan2(aim.x, aim.z) : undefined;
    if (run && input.upgrade) run.upgrade(survivalSkills.indexOf(input.upgrade) as Skill);
    if (this.encounter === 'slime') {
      this.#field?.retarget(this.runner);
      steerSlime(this.match, 1, 0, SURVIVAL_MOVE_SPEED, this.#field);
    }
    this.run?.beforeStep();
    this.match.step(input.auto || input.shoot ? 0 : -1, yaw);
    this.run?.afterStep();
    for (const change of this.match.healthChanges)
      if (change.tick === this.tick && change.target !== 0 && change.amount < 0)
        this.damage -= change.amount;
  }
}
