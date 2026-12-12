import {
  type CombatTerrain,
  mapTerrain,
  terrainGround,
  terrainSight,
  terrainSkillGeometry,
} from '../combat/combat-terrain.ts';
import { heroRegeneration } from '#content/combat/regeneration.ts';
import type { TerrainQuery } from '../terrain/terrain.ts';
import { createFlowField, type FlowField, type FlowHints } from '../terrain/flow-field.ts';
import { placementNear } from '../terrain/placement.ts';
import { MapRegions, spawnPlace } from '../terrain/map-regions.ts';
import { SeededRandom } from './random.ts';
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
  boundFieldPoint,
  moveOnField,
  OPEN_FIELD_SIZE,
  FIELD_MOVE_SPEED,
  FIELD_TICK_RATE,
  type FieldPoint,
} from './field-movement.ts';
import { secondsToTicks } from './tick-time.ts';
import { slime, steerSlime } from '../monsters/slime.ts';
import { steerMonster } from '../monsters/monster-steering.ts';
import { deployablePoint } from '../combat/deployables.ts';
import { MapStructures } from '../structures/map-structures.ts';
import type { MapBattleState } from './map-scenario.ts';
import { mapOpponentOffsets, slimeEncounter, slimeSpawn } from './slime-encounter.ts';
import { monsterBite, monsterKinds, type MonsterKindId } from '../monsters/monster-kinds.ts';
import { FIELD_DORMANT_TICKS, FieldMatch } from './field-match.ts';
import type { FieldMonsterPool, FieldRun, FieldRunRules } from './field-run.ts';
import type { PracticeEncounter, PracticeInput } from './practice-session.ts';
import { FieldSession, fieldSkills, type FieldAttackControl } from './field-session.ts';

/** Version of field practice and the runs on it. Existing sessions trace back to version 99. */
const PRACTICE_RULES_VERSION = 117;

/** The open field. `speedOf` scales how fast a body moves, such as the player's stride augment. */
const fieldTerrain = (speedOf: (body: FieldPoint) => number) => ({
  bound: boundFieldPoint,
  move: (point: FieldPoint, yaw: number, magnitude: number, tickRate: number) =>
    moveOnField(
      point,
      { x: Math.sin(yaw), z: Math.cos(yaw) },
      magnitude * speedOf(point),
      tickRate,
    ),
});
/** The flat field a fog covers where there is no map. */
const openField = {
  bounds: {
    minX: -OPEN_FIELD_SIZE / 2,
    maxX: OPEN_FIELD_SIZE / 2,
    minZ: -OPEN_FIELD_SIZE / 2,
    maxZ: OPEN_FIELD_SIZE / 2,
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
function reserveOf(pool: FieldMonsterPool) {
  return (Object.entries(pool) as [MonsterKindId, number][]).flatMap(([kind, count]) =>
    Array.from({ length: count }, () => kind),
  );
}

/**
 * The practice field: one hero on a field of training dummies, one slime, the proving ground, a
 * map's battle, or a mode's run of rounds. The hero's controls and readouts are the shared
 * `FieldSession`; this adds who stands on the field and steps the run a mode hands in.
 */
export class HeroPractice<Run extends FieldRun = FieldRun> extends FieldSession<PracticeInput> {
  readonly encounter: PracticeEncounter;
  readonly map: FieldMapSource | undefined;
  /** The rounds, levels and monsters of a run. Absent on the practice fields. */
  readonly run: Run | undefined;
  /** The way monsters find to the player over ground with obstacles. */
  #field: FlowField | undefined;
  /** What the map tells the way-finding beyond its terrain. */
  readonly #hints: FlowHints | undefined;
  readonly structures?: MapStructures;

  /**
   * `map`: ground with height and obstacles to play on instead of the open meadow, by its id or as
   * ground already built. The proving ground's dummies always stand on the proving ground. Bodies
   * spawn where they are placed and keep off walls by half a metre. `rules`: the run a mode
   * plays on the field and the monsters it reserves, which the `run` encounter needs.
   */
  constructor(
    hero: HeroId,
    requested: PracticeEncounter = 'practice',
    seed = 1,
    map?: TerrainQuery | FieldMapSource,
    attacks: FieldAttackControl = 'assisted',
    rules?: FieldRunRules<Run>,
  ) {
    const definition = heroDefinition(hero);
    const proving = requested === 'terrain';
    const suppliedGround = typeof map === 'object' && 'groundAt' in map ? map : undefined;
    const source = proving
      ? 'proving'
      : typeof map === 'string' || (map && 'spec' in map)
        ? map
        : undefined;
    const fieldMap = resolveFieldMap(source);
    const battle =
      requested === 'practice' || requested === 'map-battle' ? fieldMap?.battle : undefined;
    const encounter: PracticeEncounter = battle ? 'map-battle' : requested;
    const ground = fieldMap
      ? buildTerrain(
          fieldMap.spec,
          undefined,
          battle && new Set(battle.structures.map((s) => s.placement)),
        )
      : suppliedGround;
    const structures =
      battle && ground
        ? new MapStructures(battle.structures, ground, fieldMap?.spec.placements ?? [])
        : undefined;
    const radius = 0.5;
    const hints = fieldMap?.navigation;
    const field =
      ground && (encounter === 'slime' || encounter === 'run' || battle)
        ? createFlowField(ground, { radius, hints })
        : undefined;
    const tickRate = FIELD_TICK_RATE;
    const running = encounter === 'run';
    if (running && !rules) throw new Error('A run on the field needs its rules');
    const reserve = running ? reserveOf(rules!.pool) : [];
    const kindOf = (slot: number) => (slot ? reserve[slot - 1] : undefined);
    const start = fieldMap?.spec.spawn ?? { x: 0, z: 0 };
    const place = battle && ground ? placementNear(ground, radius) : undefined;
    const fitSpawn = (p: FieldPoint) => place?.(p, { next: () => 0 }) ?? p;
    // A map that places the other side (team 1) starts them there, in turn; else around the player.
    const opponents = fieldMap?.spawns?.filter((spawn) => spawn.team === 1) ?? [];
    const regions = new MapRegions(fieldMap?.regions ?? []);
    const draw = new SeededRandom(seed);
    const enemies = battle
      ? mapOpponentOffsets.map((p, i) =>
          opponents.length
            ? (spawnPlace(opponents[i % opponents.length]!, regions, () => draw.next(), fitSpawn) ??
              fitSpawn(start))
            : fitSpawn({ x: start.x + p.x, z: start.z + p.z }),
        )
      : running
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
          position: enemies[slot - 1] ?? (battle ? fitSpawn(start) : start),
          stats: kindOf(slot)
            ? {
                ...definition.stats,
                hp: monsterKinds[kindOf(slot)!].hp,
                basicAttack: monsterKinds[kindOf(slot)!].damage,
                cooldown: secondsToTicks(monsterKinds[kindOf(slot)!].cycleSeconds, tickRate),
              }
            : slot && (encounter === 'slime' || battle)
              ? {
                  ...definition.stats,
                  hp: slime.hp,
                  basicAttack: slime.damage,
                  cooldown: secondsToTicks(slime.cycleSeconds, tickRate),
                }
              : definition.stats,
          modifiers: {},
          rageLoadout: {},
        };
      }),
      tickRate,
    );
    // The practice fields start with the ultimate ready; a run earns it.
    if (!running) roster.combatants[0]!.rage = 100;
    if (encounter === 'practice' || proving)
      for (const combatant of roster.combatants.slice(1)) combatant.trainingDummy = true;
    let run: Run | undefined;
    const speedOf = (body: FieldPoint) =>
      run && 'slot' in body && body.slot === 0 ? 1 + run.moveSpeedPercent / 100 : 1;
    const terrain: CombatTerrain = ground
      ? mapTerrain(ground, { speed: FIELD_MOVE_SPEED, speedOf, radius })
      : fieldTerrain(speedOf);
    const skillGeometry = terrainSkillGeometry(terrain, tickRate);
    const directControl = attacks === 'direct' ? { facing: 0 } : undefined;
    const facing = (body: { slot: number; yaw: number }) =>
      body.slot === 0 && directControl ? directControl.facing : body.yaw;
    const match = new (running ? FieldMatch : CombatMatch)({
      roster,
      fieldObjects: structures?.items,
      ...(directControl && {
        idleFacing: facing,
        forward: facing,
        projectileBody: (r) => {
          const kind = battle && r.slot !== 0 ? 'slime' : run?.enemyKind(r.slot);
          return kind
            ? { height: monsterKinds[kind].bodyHeight, radius: monsterKinds[kind].bodyRadius }
            : undefined;
        },
      }),
      ground: terrainGround(terrain),
      sight: terrainSight(terrain),
      skillGeometry: () => skillGeometry,
      tickRate,
      rulesVersion: PRACTICE_RULES_VERSION,
      // The player's hero regenerates; monsters and dummies keep their wounds.
      regeneration: (combatant) =>
        combatant.slot === 0 ? heroRegeneration(combatant.hero) : undefined,
      training:
        encounter === 'practice' || proving
          ? { dummySlot: 1, lastDamage: 0, totalDamage: 0 }
          : undefined,
      npcBasicAttack: running
        ? (combatant) => {
            const kind = kindOf(combatant.slot);
            return kind && monsterBite(monsterKinds[kind]);
          }
        : encounter === 'slime' || battle
          ? (combatant) => (combatant.slot ? slime : undefined)
          : undefined,
      hitRules: {
        knockoutVisibleTicks: 4 * tickRate,
        assistWindowTicks: 5 * tickRate,
        // In a run nobody comes back by themselves: the run summons monsters, and a fallen
        // player ends it.
        respawnTicks: (deaths, victim) =>
          running || battle?.elimination
            ? FIELD_DORMANT_TICKS
            : encounter === 'slime' || battle
              ? secondsToTicks(victim.slot ? slimeEncounter.respawnSeconds : 2, tickRate)
              : Math.min(35, 10 + 5 * Math.max(0, deaths - 1)) * tickRate,
        height: combatantHeight,
        // A crowd biting the player at once lands one bite every 0.27 s.
        ...(running && {
          basicHitGuardTicks: (victim: { slot: number }) =>
            victim.slot === 0 ? secondsToTicks(0.27, tickRate) : 0,
        }),
        // A pushed or pulled body stops at a wall or a ledge it could not climb.
        forceMotion: (combatant, attacker, motion) =>
          applyForcedMotion(combatant, attacker, motion, (point) =>
            terrain.clip
              ? terrain.clip(combatant, terrain.bound(point), combatant.floor)
              : terrain.bound(point),
          ),
      },
      respawn: {
        position: (slot) =>
          battle
            ? fitSpawn(enemies[slot - 1] ?? start)
            : running
              ? (run?.spawnPoint(slot) ?? { x: 0, z: 0 })
              : encounter === 'slime' && slot
                ? slimeSpawn(roster.combatants[0]!)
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
    this.#hints = hints;
    this.structures = structures;
    if (match instanceof FieldMatch)
      run = rules!.start({
        match,
        playerSlot: 0,
        reserve: reserve.map((kind, index) => ({ slot: index + 1, kind })),
        seed,
        powers: definition.powers,
        field,
        place: ground && placementNear(ground, radius),
      });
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
      this.#field?.retarget(this.combatant);
      steerSlime(this.match, 1, 0, FIELD_MOVE_SPEED, this.#field);
    }
    if (this.structures) {
      const enemies = this.match.combatants.slice(1);
      const objective = this.structures.items.find(
        (item) => item.vitals.team === this.combatant.team && item.vitals.hp > 0,
      );
      const aim =
        objective && deployablePoint(objective, enemies.find((e) => !e.respawn) ?? this.combatant);
      const prey =
        objective && aim
          ? { ...aim, floor: objective.box.bottom, targetId: objective.targetId }
          : this.playerSlot;
      this.#field?.retarget(aim ?? this.combatant);
      for (const enemy of enemies)
        steerMonster(this.match, enemy.slot, prey, FIELD_MOVE_SPEED, slime, enemies, this.#field);
    }
    run?.beforeStep();
  }
  protected override afterStep() {
    if (this.terrain && this.structures?.settle(this.terrain))
      this.#field = createFlowField(this.terrain, { radius: 0.5, hints: this.#hints });
    this.run?.afterStep();
  }
  get mapBattleState(): MapBattleState | undefined {
    if (!this.structures) return;
    const players = this.match.combatants;
    return {
      kills: this.combatant.kills,
      playerAlive: !this.combatant.respawn && this.combatant.hp > 0,
      participants: players.length,
      alive: players.filter((r) => !r.respawn && r.hp > 0).length,
      destroyed: this.structures.destroyed,
      objects: this.structures.items.map(({ spec, vitals }) => ({
        id: spec.id,
        hp: vitals.hp,
        maxHp: vitals.maxHp,
      })),
    };
  }
}
