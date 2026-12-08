import {
  type CombatTerrain,
  mapTerrain,
  terrainGround,
  terrainSight,
  terrainSkillGeometry,
} from '../combat/combat-terrain.ts';
import type { TerrainQuery } from '../terrain/terrain.ts';
import { createFlowField, type FlowField } from '../terrain/flow-field.ts';
import { placementNear } from '../terrain/placement.ts';
import type { VisionRules } from '../vision/vision.ts';
import { buildTerrain } from '../terrain/build-terrain.ts';
import { resolveFieldMap, type FieldMapSource } from '#content/terrain/field-maps.ts';
import { heroDefinition, loadHeroes } from '../heroes/hero-catalog.ts';
import type { HeroId } from '../heroes/hero-id.ts';
import { CombatMatch } from '../combat/combat-match.ts';
import { createCombatRoster } from '../combat/combat-roster.ts';
import type { Skill, Team } from '../combat/combat-state.ts';
import { combatantHeight } from '../combat/combatant-height.ts';
import { applyForcedMotion } from '../combat/movement/forced-motion.ts';
import {
  boundSurvivalPoint,
  moveSurvivor,
  SURVIVAL_FIELD_SIZE,
  SURVIVAL_MOVE_SPEED,
  SURVIVAL_TICK_RATE,
  type SurvivalPosition,
} from './field-movement.ts';
import { secondsToTicks } from '../session/tick-time.ts';
import { slime, steerSlime } from '../monsters/slime.ts';
import { slimeEncounter, slimeSpawn } from './slime-encounter.ts';
import { monsterKinds, type MonsterKindId } from '../monsters/monster-kinds.ts';
import { survivalStageOne } from '#content/survivors/survival-stage.ts';
import { FIELD_DORMANT_TICKS, FieldMatch } from '../session/field-match.ts';
import { SurvivalRun } from './run/survival-run.ts';
import type { SurvivalPool } from './run/survival-round.ts';
import type { PracticeEncounter, PracticeInput } from './practice-session.ts';
import { FieldSession, fieldSkills, type FieldAttackControl } from '../session/field-session.ts';

/** Version of field practice and survival runs. Existing sessions trace back to version 99. */
const SURVIVAL_RULES_VERSION = 101;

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
/** The flat field a fog covers where there is no map. */
const openField = {
  bounds: {
    minX: -SURVIVAL_FIELD_SIZE / 2,
    maxX: SURVIVAL_FIELD_SIZE / 2,
    minZ: -SURVIVAL_FIELD_SIZE / 2,
    maxZ: SURVIVAL_FIELD_SIZE / 2,
  },
  groundAt: () => 0,
};
/** How far the player sees on a practice field with its fog on. */
const practiceVision: VisionRules = { radius: 9 };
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
  map?: FieldMapSource,
  attacks: FieldAttackControl = 'assisted',
) {
  await loadHeroes([hero, 'rend']);
  return new HeroPractice(hero, encounter, seed, map, attacks);
}

/** The reserved monster slots of a run, in slot order after the player. */
function reserveOf(pool: SurvivalPool) {
  return (Object.entries(pool) as [MonsterKindId, number][]).flatMap(([kind, count]) =>
    Array.from({ length: count }, () => kind),
  );
}

/**
 * The survivors field: one hero on a field of training dummies, one slime, the proving ground, or
 * a full run of rounds. The hero's controls and readouts are the shared `FieldSession`; this adds
 * who stands on the field and the run's own steps.
 */
export class HeroPractice extends FieldSession<PracticeInput> {
  readonly encounter: PracticeEncounter;
  readonly map: FieldMapSource | undefined;
  /** The rounds, levels and monsters of a run. Absent on the practice fields. */
  readonly run: SurvivalRun | undefined;
  /** The way monsters find to the player over ground with obstacles. */
  readonly #field: FlowField | undefined;

  /**
   * `map`: ground with height and obstacles to play on instead of the open meadow, by its id or as
   * ground already built. The proving ground's dummies always stand on the proving ground. Bodies
   * spawn where they are placed and keep off walls by half a metre.
   */
  constructor(
    hero: HeroId,
    encounter: PracticeEncounter = 'practice',
    seed = 1,
    map?: TerrainQuery | FieldMapSource,
    attacks: FieldAttackControl = 'assisted',
  ) {
    const definition = heroDefinition(hero);
    const proving = encounter === 'terrain';
    const suppliedGround = typeof map === 'object' && 'groundAt' in map ? map : undefined;
    const source = proving
      ? 'proving'
      : typeof map === 'string' || (map && 'spec' in map)
        ? map
        : undefined;
    const fieldMap = resolveFieldMap(source);
    const ground = fieldMap ? buildTerrain(fieldMap.spec) : suppliedGround;
    const radius = 0.5;
    const field =
      ground && (encounter === 'slime' || encounter === 'run')
        ? createFlowField(ground, { radius })
        : undefined;
    const tickRate = SURVIVAL_TICK_RATE;
    const running = encounter === 'run';
    const stage = survivalStageOne;
    const reserve = running ? reserveOf(stage.pool) : [];
    const kindOf = (slot: number) => (slot ? reserve[slot - 1] : undefined);
    const start = fieldMap?.spec.spawn ?? { x: 0, z: 0 };
    const enemies = running
      ? reserve.map(() => ({ x: 0, z: 0 }))
      : encounter === 'slime'
        ? [slimeSpawn(start)]
        : proving
          ? terrainTargets
          : targets;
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
    const terrain: CombatTerrain = ground
      ? mapTerrain(ground, { speed: SURVIVAL_MOVE_SPEED, speedOf, radius })
      : fieldTerrain(speedOf);
    const skillGeometry = terrainSkillGeometry(terrain, tickRate);
    const directControl = attacks === 'direct' ? { facing: 0 } : undefined;
    const facing = (body: { slot: number; yaw: number }) =>
      body.slot === 0 && directControl ? directControl.facing : body.yaw;
    const match = new (running ? FieldMatch : CombatMatch)({
      roster,
      ...(directControl && {
        idleFacing: facing,
        forward: facing,
        projectileBody: (r) => {
          const kind = run?.enemyKind(r.slot);
          return kind
            ? { height: monsterKinds[kind].bodyHeight, radius: monsterKinds[kind].bodyRadius }
            : undefined;
        },
      }),
      ground: terrainGround(terrain),
      sight: terrainSight(terrain),
      skillGeometry: () => skillGeometry,
      tickRate,
      rulesVersion: SURVIVAL_RULES_VERSION,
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
            ? FIELD_DORMANT_TICKS
            : encounter === 'slime'
              ? secondsToTicks(victim.slot ? slimeEncounter.respawnSeconds : 2, tickRate)
              : Math.min(35, 10 + 5 * Math.max(0, deaths - 1)) * tickRate,
        height: combatantHeight,
        // A crowd biting the player at once lands one bite every 0.27 s.
        ...(running && {
          basicHitGuardTicks: (victim: { slot: number }) =>
            victim.slot === 0 ? secondsToTicks(0.27, tickRate) : 0,
        }),
        // A pushed or pulled body stops at a wall or a ledge it could not climb.
        forceMotion: (runner, attacker, motion) =>
          applyForcedMotion(runner, attacker, motion, (point) =>
            terrain.clip
              ? terrain.clip(runner, terrain.bound(point), runner.floor)
              : terrain.bound(point),
          ),
      },
      respawn: {
        position: (slot) =>
          running
            ? (run?.spawnPoint(slot) ?? { x: 0, z: 0 })
            : encounter === 'slime' && slot
              ? slimeSpawn(roster.runners[0]!)
              : (enemies[slot - 1] ?? start),
        protectionTicks: (slot) => (slot === 0 ? secondsToTicks(1.5, tickRate) : 0),
      },
    });
    // The practice fields can show a fog, switched on from the field; a run keeps none for now.
    super(match, {
      directControl,
      terrain: ground,
      fieldVision: running ? undefined : practiceVision,
      openGround: openField,
    });
    this.encounter = encounter;
    this.map = source;
    this.#field = field;
    if (match instanceof FieldMatch)
      run = new SurvivalRun(
        match,
        0,
        stage,
        reserve.map((kind, index) => ({ slot: index + 1, kind })),
        seed,
        definition.powers,
        field,
        ground && placementNear(ground, radius),
      );
    this.run = run;
  }

  /** A finished run stands still; a run waits, untouched, while the player picks an augment. */
  protected override held(input: PracticeInput) {
    const run = this.run;
    if (run?.outcome) return true;
    if (run && input.choose !== undefined) run.choose(input.choose);
    return !!run?.choices;
  }
  protected override beforeStep(input: PracticeInput) {
    const run = this.run;
    if (run && input.upgrade) run.upgrade(fieldSkills.indexOf(input.upgrade) as Skill);
    if (this.encounter === 'slime') {
      this.#field?.retarget(this.runner);
      steerSlime(this.match, 1, 0, SURVIVAL_MOVE_SPEED, this.#field);
    }
    run?.beforeStep();
  }
  protected override afterStep() {
    this.run?.afterStep();
  }
}
