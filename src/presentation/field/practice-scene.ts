import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import type { Draw, Frame, Ink, NodeFrame } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { ModelSpec, StageSpec, StaticSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import type { ActorBox, AssetReport } from '@run-and-raid/engine-core/contract/report.ts';
import { clipTable } from '@run-and-raid/engine-core/runtime/clips.ts';
import { DAYLIGHT_PROBE, FIELD_LIGHTING } from '#content/terrain/field-lighting.ts';
import { actorShadow } from '../combat/actor-shadow.ts';
import { openFieldGroundTexture, practiceTarget } from '#content/combat/field-assets.ts';
import { slimeModel } from '#content/monsters/slime.ts';
import { mapOpponentOffsets } from '#game/session/slime-encounter.ts';
import { monsterModelId, monsterModels } from '#content/monsters/monster-models.ts';
import { resolveFieldMap, type FieldMapSource } from '#content/terrain/field-maps.ts';
import { hillHeight, placedCollider, type TerrainSpec } from '#game/terrain/terrain.ts';
import {
  boundsBox,
  propAssetId,
  propBounds,
  propModelUrl,
  propYaw,
  type TerrainProp,
} from '#content/terrain/medieval-props.ts';
import { terrainStatics as mapStatics } from '../terrain/terrain-statics.ts';
import type { MonsterKindId } from '#game/monsters/monster-kinds.ts';
import type { FieldMonsterPool, FieldRunView } from '#game/session/field-run.ts';
import { openFieldTerrain, openFieldProps, terrainTint } from '#content/terrain/open-field.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { OPEN_FIELD_SIZE } from '#game/session/field-movement.ts';
import type { PracticeEncounter } from '#game/session/practice-session.ts';
import { heroModelSpec, type HeroModelSource } from '../actors/hero-model.ts';
import { monsterWarningDraws } from '../actors/monster-warning-draws.ts';
import { aimGuideDraws } from '../combat/aim/aim-guide.ts';
import { summonModelSpecs, summonPreviewFrame } from '../combat/aim/summon-preview.ts';
import { combatAccentDraws } from '../combat/effects/combat-accent-draws.ts';
import { combatSharedDraws } from '../combat/effects/combat-shared-draws.ts';
import { createTurretFrames, turretModelSpecs } from '../combat/effects/deployed/turrets.ts';
import type { StatusName } from '../combat/effects/status/status-marks.ts';
import type { CombatantView } from '#game/combat/combat-state.ts';
import { createFxHomingSampler } from '../combat/effects/effect-space.ts';
import { fuelGaugeDraws } from '../combat/hud/fuel-gauge.ts';
import { damageTrail, healthBarLook } from '../combat/hud/health-display.ts';
import { aimedCombatant, aimTargetMarkDraws } from '../combat/aim/target-mark.ts';
import { createVeil, type SightGrid } from '../vision/veil.ts';
import { barrierShellDraws } from '../combat/effects/status/barrier-shell-draws.ts';
import { heroAttachmentDraws } from '../combat/effects/hero-attachment-draws.ts';
import {
  createWeaponTrails,
  hasWeaponTrail,
  heroShoulders,
  type WeaponTrailHost,
} from '../combat/effects/motion/weapon-trail.ts';
import { combatDecoyStyle, sampleCombatDecoy } from '../combat/effects/status/decoy.ts';
import { createActorPoses } from '../actors/actor-poses.ts';
import { battleLightingSpec } from '../rendering/battle-lighting-levels.ts';
import { practiceCameraLens } from './practice-camera.ts';
import {
  createPracticeFrames,
  type PracticeActorFrame,
  type PracticeFrame,
  type PracticeFrameInput,
  type PracticeModels,
  type PracticeSceneSource,
} from './practice-frame.ts';

/** The model ids of the practice stage. Nodes name them, and the asset report is keyed by them. */
export const PRACTICE_HERO_MODEL = 'hero';
export const PRACTICE_SLIME_MODEL = 'slime';

const shadowInk = { color: '#152016', opacity: 0.55 };
const shadowRadius = 0.56;
const tellColor = '#ffac4d';
const tellThickness = 0.045;
const tellHeight = 0.045;

function hexRgb(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255] as const;
}

/**
 * A placed model's stage model: one per model and scale. The game's own models keep their bare
 * names; another document's asset is named by its asset id.
 */
const propModelId = (prop: TerrainProp) => `prop:${prop.model ?? propAssetId(prop)}@${prop.scale}`;
/** Node ids of a map's placed models, after every combat slot. */
const propNodeBase = 100_000;
/** The node of the hero's decoy, a second copy of its model. */
const decoyNode = 99_000;

/** The stage models a map's placed models need, each with as many instances as it is placed. */
function propModels(props: readonly TerrainProp[]): ModelSpec[] {
  const counts = new Map<string, { prop: TerrainProp; count: number }>();
  for (const prop of props) {
    const id = propModelId(prop);
    const seen = counts.get(id);
    if (seen) seen.count++;
    else counts.set(id, { prop, count: 1 });
  }
  return [...counts].map(([id, { prop, count }]) => {
    const asset = prop.asset;
    return {
      id,
      url: propModelUrl(prop),
      asset: asset?.name ? `prop:${asset.name}@${prop.scale}` : id,
      scale: prop.scale,
      instances: count,
      ...(asset?.shadows && { shadows: asset.shadows }),
      ...(asset?.fog === false && { fog: false }),
      ...(asset?.keepOrigin && { keepOrigin: true }),
    };
  });
}

/** Opacity of a placed model that stands between the camera and the hero. */
const seeThrough = 0.28;
/** Seconds for a placed model to fade halfway to or from see-through. */
const seeThroughHalfLife = 0.08;
/** Placed models shorter than this never hide the hero. */
const tallProp = 2;

type PropBox = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
};

/** Whether the segment from `a` to `b` passes through `box`. */
function crosses(a: Vec3, b: Vec3, box: PropBox) {
  let enter = 0,
    leave = 1;
  for (const [from, to, min, max] of [
    [a.x, b.x, box.minX, box.maxX],
    [a.y, b.y, box.minY, box.maxY],
    [a.z, b.z, box.minZ, box.maxZ],
  ] as const) {
    const delta = to - from;
    if (Math.abs(delta) < 1e-9) {
      if (from < min || from > max) return false;
      continue;
    }
    const t1 = (min - from) / delta,
      t2 = (max - from) / delta;
    enter = Math.max(enter, Math.min(t1, t2));
    leave = Math.min(leave, Math.max(t1, t2));
    if (enter > leave) return false;
  }
  return true;
}

/**
 * Tall placed models between the camera and the hero turn see-through, so a house never hides
 * who stands behind it. Returns this frame's opacity of each model, by its place in `props`.
 */
function createPropFade(props: readonly TerrainProp[], bases: readonly number[]) {
  const boxes = props.map((prop, index): PropBox | null => {
    const base = bases[index] ?? 0;
    // The whole model, not its collider: what the camera sees of it. A model of unknown size
    // never fades.
    const bounds = propBounds(prop);
    if (!bounds) return null;
    const box = placedCollider(
      { ...prop, colliders: [] },
      boundsBox(bounds, prop.scale, 'wall'),
      base,
    );
    if (box.top - base < tallProp) return null;
    return {
      minX: box.x - box.halfX,
      maxX: box.x + box.halfX,
      minZ: box.z - box.halfZ,
      maxZ: box.z + box.halfZ,
      minY: base,
      maxY: box.top,
    };
  });
  const opacity = props.map(() => 1);
  return (eye: Vec3, hero: Vec3 | undefined, dt: number, reducedMotion: boolean) => {
    const keep = reducedMotion ? 0 : Math.pow(0.5, dt / seeThroughHalfLife);
    const feet = hero && { ...hero, y: hero.y + 0.4 };
    const head = hero && { ...hero, y: hero.y + 1.7 };
    for (const [index, box] of boxes.entries()) {
      const hides = !!box && !!feet && (crosses(eye, feet, box) || crosses(eye, head!, box));
      const target = hides ? seeThrough : 1;
      const from = opacity[index]!;
      opacity[index] = Math.abs(target - from) < 0.01 ? target : target + (from - target) * keep;
    }
    return opacity;
  };
}

/** A map's placed models as nodes, standing on the ground under them. They never move. */
/** `bases`: the height each model stands on, as the terrain placed it. */
export function propNodes(props: readonly TerrainProp[], bases: readonly number[]): NodeFrame[] {
  return props.map((prop, index) => ({
    id: propNodeBase + index,
    model: propModelId(prop),
    visible: true,
    position: { x: prop.x, y: bases[index] ?? 0, z: prop.z },
    yaw: propYaw(prop),
  }));
}

function terrainStatics(
  map?: TerrainSpec,
  clear?: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  },
): StaticSpec[] {
  const { subdivisions, grass, path, edge, stone } = openFieldTerrain;
  const side = subdivisions + 1;
  const turf = hexRgb(grass);
  const trail = hexRgb(path);
  const vertexColors: number[] = [];
  for (let index = 0; index < side * side; index++) {
    const { blend, shade } = terrainTint(
      ((index % side) / subdivisions - 0.5) * OPEN_FIELD_SIZE,
      (Math.floor(index / side) / subdivisions - 0.5) * OPEN_FIELD_SIZE,
    );
    for (let channel = 0; channel < 3; channel++)
      vertexColors.push((turf[channel]! + (trail[channel]! - turf[channel]!) * blend) * shade);
  }
  // A map keeps its own ground clear of the meadow's scrub and stones.
  // A map's hills raise the field's own ground, vertex by vertex.
  const hilly = map?.shapes.some((shape) => shape.kind === 'hill');
  const heights = hilly
    ? Array.from({ length: side * side }, (_, index) =>
        hillHeight(
          map!.shapes,
          ((index % side) / subdivisions - 0.5) * OPEN_FIELD_SIZE,
          (Math.floor(index / side) / subdivisions - 0.5) * OPEN_FIELD_SIZE,
        ),
      )
    : undefined;
  const props = [...openFieldProps()].filter(
    ({ x, z }) => !clear || x < clear.minX || x > clear.maxX || z < clear.minZ || z > clear.maxZ,
  );
  const instances = (kind: 'scrub' | 'stone', color: string): StaticSpec => ({
    kind: 'instances',
    id: kind,
    mesh: 'rock',
    color,
    items: props
      .filter((prop) => prop.kind === kind)
      .map(({ x, y, z, yaw, width, height, depth }) => ({
        position: { x, y, z },
        yaw,
        size: { x: width, y: height, z: depth },
      })),
  });
  return [
    {
      kind: 'ground',
      id: 'meadow',
      size: OPEN_FIELD_SIZE,
      y: 0,
      subdivisions,
      vertexColors,
      ...(heights && { heights }),
      texture: {
        url: openFieldGroundTexture,
        asset: 'ground',
        repeat: OPEN_FIELD_SIZE / openFieldTerrain.repeatMetres,
      },
      receiveShadows: true,
    },
    {
      kind: 'ground',
      id: 'beyond field',
      size: openFieldTerrain.outsideSize,
      y: openFieldTerrain.outsideY,
      subdivisions: 1,
      color: edge,
      receiveShadows: false,
    },
    instances('scrub', edge),
    instances('stone', stone),
  ];
}

/**
 * The practice field for a driver to prepare: lens, lights, ground, props and models. `monsters`:
 * the kinds a run reserves, and how many of each can stand on the field at once.
 */
export function practiceStageSpec(
  hero: HeroId,
  encounter: PracticeEncounter,
  model: HeroModelSource,
  sourceMap?: FieldMapSource,
  monsters: FieldMonsterPool = {},
): StageSpec {
  const map = resolveFieldMap(sourceMap);
  const half = OPEN_FIELD_SIZE / 2;
  const { mapSize, frustumPadding, depthBias, normalBias, darkness } = FIELD_LIGHTING.shadow;
  const models: ModelSpec[] = [
    // A hero who leaves a decoy shows a second copy of its model.
    heroModelSpec(PRACTICE_HERO_MODEL, hero, model, { instances: combatDecoyStyle(hero) ? 2 : 1 }),
    ...summonModelSpecs([{ hero, outfit: model.outfitId }]),
    ...turretModelSpecs([{ hero, outfit: model.outfitId }]),
    ...(map ? propModels(map.props) : []),
  ];
  if (encounter === 'slime' || encounter === 'map-battle')
    models.push({
      id: PRACTICE_SLIME_MODEL,
      url: slimeModel.url,
      asset: 'slime',
      scale: slimeModel.scale,
      ...(encounter === 'map-battle' && { instances: mapOpponentOffsets.length }),
    });
  if (encounter === 'run')
    for (const [kind, look] of Object.entries(monsterModels)) {
      // One instance for each monster of the kind that can stand on the field at once.
      const count = monsters[kind as MonsterKindId] ?? 0;
      if (count)
        models.push({
          id: monsterModelId(kind as MonsterKindId),
          url: look.url,
          asset: 'monster ' + kind,
          scale: look.scale,
          instances: count,
        });
    }
  return {
    lens: practiceCameraLens,
    environment: {
      background: openFieldTerrain.background,
      lighting: battleLightingSpec(FIELD_LIGHTING),
      probe: DAYLIGHT_PROBE,
      shadow: {
        min: { x: -half, y: 0, z: -half },
        max: { x: half, y: map ? 24 : 8, z: half },
        mapSize,
        frustumPadding,
        depthBias,
        normalBias,
        darkness,
      },
    },
    models,
    // A map stands its ledges, walls and hazards on the meadow.
    statics: map
      ? [
          ...terrainStatics(map.spec, {
            minX: -map.spec.sizeX / 2,
            maxX: map.spec.sizeX / 2,
            minZ: -map.spec.sizeZ / 2,
            maxZ: map.spec.sizeZ / 2,
          }),
          ...mapStatics(
            map.spec,
            'look' in map ? map.look : undefined,
            // Raised ground and ramps wear the meadow's earth.
            'look' in map
              ? {
                  url: openFieldGroundTexture,
                  asset: 'ground',
                  repeatMetres: openFieldTerrain.repeatMetres,
                  color: openFieldTerrain.grass,
                }
              : undefined,
          ),
        ]
      : terrainStatics(),
  };
}

/** The clip tables and boxes the scene builder needs, from what the driver measured. */
export function practiceModels(report: AssetReport): PracticeModels {
  const hero = report.models[PRACTICE_HERO_MODEL];
  if (!hero) throw new Error('The stage did not report the hero model');
  const slime = report.models[PRACTICE_SLIME_MODEL];
  const monsters: Record<string, { clips: ReturnType<typeof clipTable>; box: ActorBox }> = {};
  for (const kind of Object.keys(monsterModels) as MonsterKindId[]) {
    const reported = report.models[monsterModelId(kind)];
    if (reported)
      monsters[monsterModelId(kind)] = { clips: clipTable(reported.clips), box: reported.box };
  }
  return {
    hero: clipTable(hero.clips),
    heroHeight: hero.box.head,
    slime: slime && clipTable(slime.clips),
    boxes: { hero: hero.box, slime: slime?.box },
    ...(Object.keys(monsters).length && { monsters }),
  };
}

const gemInk = { color: '#7ff3ff', opacity: 0.95 } as const;
const lightningCore = '#f4fbff';
const lightningRim = '#8fd8ff';
/** Height of the column of light over a lightning strike's ring. */
const columnHeight = 7;

/**
 * What a run lays on the field: experience gems spinning above the grass, the warnings and blows
 * of its monsters' acts, and the arena's lightning, first as a ring that fills toward its strike
 * and then as a bolt from the sky. `tickRate`: the match's ticks a second.
 */
export function fieldRunDraws(
  run: FieldRunView,
  clock: number,
  state: PracticeFrame,
  tickRate = 30,
): Draw[] {
  const draws: Draw[] = [];
  const seconds = state.seconds;
  // Everything a run lays on the field stands on the ground where it is, a ledge or a hill too.
  const ground = (x: number, z: number) => state.groundAt?.(x, z) ?? 0;
  draws.push(
    ...monsterWarningDraws({
      warnings: state.sees
        ? run.telegraphs.filter((warning) =>
            warning.shape === 'line'
              ? state.sees!(warning.from.x, warning.from.z)
              : state.sees!(warning.x, warning.z),
          )
        : run.telegraphs,
      mended: run.mended,
      clock,
      tickRate,
      ground,
      bodyAt: (slot) => {
        const actor = state.actors[slot];
        return actor?.visible ? { position: actor.position, head: actor.barHeight } : undefined;
      },
    }),
  );
  for (const gem of run.gems) {
    const size = 0.16 + Math.min(0.2, gem.value * 0.03);
    const bob = ground(gem.x, gem.z) + 0.32 + Math.sin(seconds * 3 + gem.id) * 0.06;
    draws.push(
      {
        kind: 'shape',
        shape: 'octahedron',
        center: { x: gem.x, y: bob, z: gem.z },
        size: { x: size, y: size * 1.6, z: size },
        yaw: seconds * 2 + gem.id,
        ink: gemInk,
        surface: 'flat',
      },
      {
        kind: 'sprite',
        center: { x: gem.x, y: bob, z: gem.z },
        width: size * 4,
        height: size * 4,
        rotation: 0,
        ink: { color: gemInk.color, opacity: 0.45, pattern: 'halo', blend: 'add' },
      },
    );
  }
  for (const flourish of run.flourishes) {
    const age = Math.max(0, clock - flourish.tick) / 15;
    const fade = Math.max(0, 1 - age);
    if (fade <= 0) continue;
    if (flourish.kind === 'chain') {
      // A bolt that jumps from one monster to the next, kinked at its middle.
      const { from, to } = flourish;
      const lift = (point: { x: number; z: number }) => ground(point.x, point.z) + 0.9;
      const mid = {
        x: (from.x + to.x) / 2 + (to.z - from.z) * 0.18,
        z: (from.z + to.z) / 2 - (to.x - from.x) * 0.18,
      };
      for (const [a, b] of [
        [from, mid],
        [mid, to],
      ] as const)
        draws.push({
          kind: 'beam',
          from: { x: a.x, y: lift(a), z: a.z },
          to: { x: b.x, y: lift(b), z: b.z },
          width: 0.09,
          ink: { color: '#c9f2ff', opacity: fade, blend: 'add' },
        });
      continue;
    }
    // A burst or a pulse: a ring that runs out to its reach and fades.
    const blast = flourish.kind === 'blast';
    const floor = ground(flourish.x, flourish.z);
    draws.push({
      kind: 'ring',
      center: { x: flourish.x, y: floor + 0.06, z: flourish.z },
      radius: flourish.radius * (0.35 + 0.65 * Math.min(1, age * 2)),
      thickness: 0.06,
      ink: { color: blast ? '#ffb15c' : '#ffe9a6', opacity: 0.9 * fade },
    });
    if (blast)
      draws.push({
        kind: 'sprite',
        center: { x: flourish.x, y: floor + 0.6, z: flourish.z },
        width: flourish.radius * 1.6,
        height: flourish.radius * 1.6,
        rotation: 0,
        ink: { color: '#ff9a4a', opacity: 0.7 * fade, pattern: 'burst', blend: 'add' },
      });
  }
  for (const strike of run.strikes) {
    const { x, z, radius, warnedTick, strikeTick } = strike;
    const floor = ground(x, z);
    // Lightning falls from the sky in a column (`sky`): its ring lies on whatever ground it
    // crosses, up a ledge or down a cliff, and a pale column marks the air it fills.
    const rim = (scale: number, ink: Ink): Draw => ({
      kind: 'polyline',
      points: Array.from({ length: 40 }, (_, index) => {
        const angle = (index / 40) * 2 * Math.PI;
        const px = x + Math.sin(angle) * radius * scale;
        const pz = z + Math.cos(angle) * radius * scale;
        return { x: px, y: ground(px, pz) + 0.06, z: pz };
      }),
      closed: true,
      width: 0.1,
      ink,
    });
    if (clock < strikeTick) {
      // The warning: the rim on the ground and a column of light filling as the strike nears.
      const charge = Math.max(0, Math.min(1, (clock - warnedTick) / (strikeTick - warnedTick)));
      draws.push(rim(1, { color: lightningRim, opacity: 0.55 + charge * 0.4 }), {
        kind: 'shape',
        shape: 'cylinder',
        center: { x, y: floor + columnHeight / 2, z },
        size: { x: radius * 2 * charge, y: columnHeight, z: radius * 2 * charge },
        yaw: 0,
        surface: 'shell',
        ink: { color: lightningRim, opacity: 0.12 + charge * 0.25, blend: 'add' },
      });
      continue;
    }
    // The strike: a bolt from the sky that fades, and a flash on the ground.
    const age = (clock - strikeTick) / 14;
    const fade = Math.max(0, 1 - age);
    const kinks = [0, 0.35, -0.3, 0.25, -0.15, 0];
    for (let index = 1; index < kinks.length; index++) {
      // The bolt falls from the same height above the ground wherever it strikes.
      const top = floor + 9 - (index - 1) * 1.8;
      const bottom = floor + 9 - index * 1.8;
      draws.push({
        kind: 'beam',
        from: { x: x + kinks[index - 1]!, y: top, z },
        to: { x: x + kinks[index]!, y: Math.max(floor, bottom), z },
        width: 0.14,
        ink: { color: lightningCore, opacity: fade, blend: 'add' },
      });
    }
    draws.push(
      {
        kind: 'sprite',
        center: { x, y: floor + 0.4, z },
        width: radius * 2.4,
        height: radius * 2.4,
        rotation: 0,
        ink: { color: lightningRim, opacity: 0.8 * fade, pattern: 'burst', blend: 'add' },
      },
      rim(1 + age * 0.3, { color: lightningCore, opacity: fade }),
    );
  }
  return draws;
}

function targetDraws({ position, hit, opacity = 1 }: PracticeActorFrame): Draw[] {
  const { stand, face } = practiceTarget;
  return [
    {
      kind: 'shape',
      shape: 'cylinder',
      center: { x: position.x, y: position.y + stand.height / 2, z: position.z },
      size: { x: stand.radius * 2, y: stand.height, z: stand.radius * 2 },
      yaw: 0,
      ink: { color: stand.color, opacity },
    },
    {
      kind: 'shape',
      shape: 'sphere',
      center: { x: position.x, y: position.y + face.centre, z: position.z },
      size: { x: face.diameter, y: face.diameter, z: face.diameter * face.depthScale },
      yaw: 0,
      ink: { color: hit ? face.hitColor : face.color, opacity },
    },
  ];
}

/**
 * Build the frame a driver draws from the running practice session. `state` is the same scene
 * before it became nodes and draws; the aim helper answers from it.
 */
export function createPracticeScene(
  source: PracticeSceneSource,
  report: AssetReport,
  /** The outfit the player's hero wears, such as `hof/western`, for what its skills set down. */
  outfit?: string | null,
  /** Where the stage posed the hero's weapon, for its trail. No trail when absent. */
  trailHost?: WeaponTrailHost,
  /** The words a status is named by over a combatant. No names when absent. */
  statusName?: (name: StatusName) => string,
) {
  const models = practiceModels(report);
  const frames = createPracticeFrames(source, models);
  let veil: ({ grid: SightGrid; radius: number } & ReturnType<typeof createVeil>) | null = null;
  const homing = createFxHomingSampler(
    (combatant, fraction) => source.positionAfter(combatant, fraction),
    undefined,
    source.terrain?.groundAt,
  );
  // The map's placed models stand still; only the ones hiding the hero fade.
  const map = resolveFieldMap(source.map);
  const mapProps = map ? map.props : [];
  const bases = source.terrain?.placed ?? [];
  const placed = propNodes(mapProps, bases);
  const fadeProps = createPropFade(mapProps, bases);
  // A frame is a full snapshot, so an actor that keeps its facing still sends it.
  const yaws: number[] = [];
  const decoyPoses = createActorPoses(models.hero);
  const trails = trailHost && createWeaponTrails(trailHost);
  const heroEdges = report.models[PRACTICE_HERO_MODEL]?.edges;
  const turrets = createTurretFrames();
  const outfits: (string | null | undefined)[] = [];
  outfits[source.playerSlot] = outfit;

  return (input: PracticeFrameInput): { frame: Frame; state: PracticeFrame } => {
    const built = frames(input);
    const sight = source.vision && source.sight;
    const veiled = !!sight;
    // The scene's own fog replaces the screen layer.
    const state: PracticeFrame = veiled ? { ...built, fog: undefined } : built;
    const faded = fadeProps(
      state.camera.eye,
      state.actors[source.playerSlot]?.position,
      state.dt,
      state.reducedMotion,
    );
    const nodes: NodeFrame[] = placed.map((node, index) =>
      source.structures?.removedPlacements.has(index)
        ? { ...node, visible: false }
        : faded[index]! < 1
          ? { ...node, opacity: faded[index]! }
          : node,
    );
    const draws: Draw[] = [];
    const { combatView } = source;
    const now = combatView.tick + state.subtick;
    const caster = combatView.combatants[source.playerSlot];
    // A hero who leaves a decoy shows a second copy of itself, and fades for its own side.
    const decoy = caster && sampleCombatDecoy(caster, caster.team, now, now);
    for (const actor of state.actors) {
      const { slot, kind, visible, position } = actor;
      if (actor.yaw !== undefined) yaws[slot] = actor.yaw;
      if (kind === 'target') {
        if (visible) draws.push(...targetDraws(actor));
      } else
        nodes.push({
          id: slot,
          model: actor.model ?? (kind === 'hero' ? PRACTICE_HERO_MODEL : PRACTICE_SLIME_MODEL),
          visible,
          position,
          yaw: yaws[slot] ?? 0,
          ...(actor.pose && { pose: actor.pose.layers }),
          ...(actor.tint && { tint: actor.tint }),
          ...(actor.opacity !== undefined && { opacity: actor.opacity }),
          ...(slot === source.playerSlot &&
            decoy && { opacity: (actor.opacity ?? 1) * decoy.casterOpacity }),
        });
      if (actor.shadow)
        draws.push(
          actorShadow(
            position,
            actor.ground ?? 0,
            0.015,
            shadowRadius,
            actor.opacity === undefined
              ? shadowInk
              : { ...shadowInk, opacity: shadowInk.opacity * actor.opacity },
          ),
        );
      if (actor.bar && visible && actor.vitals.hp > 0) {
        const anchor = { x: position.x, y: position.y + actor.barHeight, z: position.z };
        const { width, thickness } = actor.bar;
        const { combatView } = source;
        const trail = damageTrail(
          combatView.healthChanges,
          slot,
          actor.vitals.hp,
          actor.vitals.max,
          combatView.tick + state.subtick,
          combatView.combatants[slot]?.tickRate ?? 30,
        );
        draws.push({
          kind: 'bar',
          anchor,
          width,
          thickness,
          ...healthBarLook(actor.vitals, actor.bar.ally, trail),
        });
        if (actor.fuel !== undefined)
          draws.push(...fuelGaugeDraws(anchor, width, thickness, actor.fuel, state.camera));
      }
    }
    const hero = state.actors[source.playerSlot];
    if (decoy && hero) {
      const { point } = decoy;
      const position = { x: point.x, y: state.groundAt?.(point.x, point.z) ?? 0, z: point.z };
      const pose = decoyPoses.idle(decoy.poseSeconds);
      nodes.push({
        id: decoyNode,
        model: PRACTICE_HERO_MODEL,
        visible: true,
        position,
        yaw: decoy.facing,
        ...(pose && { pose }),
      });
      if (decoy.hp > 0 && hero.bar)
        draws.push({
          kind: 'bar',
          anchor: { ...position, y: position.y + hero.barHeight },
          width: hero.bar.width,
          thickness: hero.bar.thickness,
          ...healthBarLook(
            {
              hp: decoy.hp,
              barrier: 0,
              total: decoy.hp,
              max: decoy.maxHp,
              invulnerable: false,
              reducedDamage: false,
              guarding: false,
            },
            decoy.ally,
          ),
        });
    }
    // What the hero keeps with it: an orb, a jet's flames, a ring at its range.
    if (caster && hero?.visible)
      draws.push(
        ...heroAttachmentDraws(
          [
            {
              combatant: caster,
              at: hero.position,
              node: source.playerSlot,
              outfit,
              showRange: true,
            },
          ],
          now,
        ),
      );
    // The hero's swung weapon leaves a trail.
    if (trails)
      draws.push(
        ...trails(
          caster && hero?.visible
            ? [
                {
                  node: source.playerSlot,
                  hero: caster.hero,
                  edges: heroEdges,
                  cue: state.swing,
                  origin: hero.position,
                  empowered: (caster.heroView.empoweredUntil ?? 0) > combatView.tick,
                },
              ]
            : [],
          now,
        ),
      );
    // Protections stand around the bodies that are shown, turned as they face.
    draws.push(
      ...barrierShellDraws(
        state.actors
          .filter(({ kind, visible }) => kind !== 'target' && visible)
          .map((actor) => ({
            at: actor.position,
            facing: yaws[actor.slot] ?? 0,
            vitals: actor.vitals,
            body: actor.slot === source.playerSlot ? models.boxes.hero : undefined,
          })),
        now / (caster?.tickRate ?? 30),
      ),
    );
    for (const tell of [...(state.tell ? [state.tell] : []), ...(state.tells ?? [])])
      draws.push({
        kind: 'ring',
        center: { ...tell.position, y: tell.position.y + tellHeight },
        radius: tell.radius,
        thickness: tellThickness,
        ink: { color: tellColor, opacity: tell.opacity },
      });
    for (const shot of source.combatView.basicProjectiles ?? []) {
      const travel = Math.min(shot.remaining, state.subtick * shot.metersPerTick);
      const x = shot.x + shot.dx * travel,
        z = shot.z + shot.dz * travel;
      const style = shot.caster === source.playerSlot ? heroFx(shot.hero)?.basic : undefined;
      // A shot flying through ground the player's side does not see is not shown.
      if (state.sees && !state.sees(x, z)) continue;
      draws.push({
        kind: 'shape',
        shape: 'sphere',
        center: { x, y: (shot.height ?? 1) + (shot.slope ?? 0) * travel, z },
        size: style?.projectileSize ?? { x: 0.36, y: 0.36, z: 0.36 },
        yaw: Math.atan2(shot.dx, shot.dz),
        ink: { color: style?.projectileColor ?? tellColor, opacity: 1 },
      });
    }
    if (source.run)
      draws.push(
        ...fieldRunDraws(
          source.run,
          source.combatView.tick + state.subtick,
          state,
          source.combatView.combatants[source.playerSlot]?.tickRate,
        ),
      );
    if (state.aim) {
      const { origin } = state.aim;
      const caster = source.combatView.combatants.find(
        ({ x, z }) => x === origin.x && z === origin.z,
      );
      const marked = state.actors[aimedCombatant(state.aim) ?? -1];
      const target = marked?.position;
      if (marked?.visible)
        draws.push(
          ...aimTargetMarkDraws(
            state.aim,
            { position: marked.position, top: marked.barHeight },
            state.camera,
            state.seconds,
            state.reducedMotion,
          ),
        );
      draws.push(
        ...aimGuideDraws(
          state.aim,
          caster && state.actors[caster.slot]?.position,
          target,
          state.groundAt,
        ),
      );
      const hologram = summonPreviewFrame({
        aim: state.aim,
        hero: caster?.hero,
        outfit: caster?.slot === source.playerSlot ? outfit : undefined,
        casterOnScreen: caster && state.actors[caster.slot]?.position,
        groundAt: state.groundAt,
        reducedMotion: state.reducedMotion,
        seconds: state.seconds,
        model: (id) => report.models[id],
      });
      nodes.push(...hologram.nodes);
      draws.push(...hologram.draws);
    }
    const effects = {
      view: source.combatView,
      subtick: state.subtick,
      positions: state.actors.map(({ position }) => position),
      height: (slot: number) => state.actors[slot]?.position.y ?? 0,
      facing: (slot: number) => yaws[slot],
      shellBody: (slot: number) => (slot === source.playerSlot ? models.boxes.hero : undefined),
      // Only the player's hero is posed from its model, so only its weapon can leave a trail.
      hasBladeTrail: (slot: number) =>
        !!trails &&
        slot === source.playerSlot &&
        hasWeaponTrail(source.combatView.combatants[slot]!.hero, heroEdges),
      camera: state.camera,
      reducedMotion: state.reducedMotion,
      homing,
      groundAt: state.groundAt,
      viewerTeam: source.combatView.combatants[source.playerSlot]?.team,
      dashPosition: (combatant: CombatantView, ticks: number) =>
        source.positionAfter(combatant, ticks),
      barHeight: (slot: number) => state.actors[slot]?.barHeight ?? 2.2,
      bodyScale: (slot: number) => state.actors[slot]?.bodyScale,
      ...(statusName && { statusName }),
      // Only the player's hero is posed from its model.
      shoulders: (slot: number) =>
        trailHost && slot === source.playerSlot
          ? heroShoulders(trailHost, source.playerSlot)
          : undefined,
    };
    // Accents and shared effects are plain draws on the frame: every renderer draws them the same.
    draws.push(...combatAccentDraws(effects), ...combatSharedDraws(effects));
    // What the hero sets down stands on the field and fires on its own.
    const set = turrets({ ...effects, outfits, model: (id) => report.models[id] });
    nodes.push(...set.nodes);
    draws.push(...set.draws);
    if (veiled) {
      if (veil?.grid !== sight || veil.radius !== source.vision!.radius)
        veil = {
          grid: sight,
          radius: source.vision!.radius,
          ...createVeil(sight, source.vision!.radius),
        };
      const team = source.combatView.combatants[source.playerSlot]?.team;
      // The eyes stand where their bodies are drawn, so the edge of sight moves smoothly.
      const eyes = source.combatView.combatants
        .filter((r) => r.team === team && !r.respawn)
        .map((r) => state.actors[r.slot]?.position ?? r);
      draws.push(veil.draw(eyes, state.dt, state.reducedMotion));
    }
    return { frame: { camera: state.camera, nodes, draws }, state };
  };
}
