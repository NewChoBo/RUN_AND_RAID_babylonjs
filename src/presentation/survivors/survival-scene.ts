import type { Capabilities } from '@run-and-raid/engine-core/contract/driver.ts';
import type { Draw, Frame, NodeFrame } from '@run-and-raid/engine-core/contract/frame.ts';
import type { ModelSpec, StageSpec, StaticSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import type { ActorBox, AssetReport } from '@run-and-raid/engine-core/contract/report.ts';
import { clipTable } from '@run-and-raid/engine-core/runtime/clips.ts';
import { SURVIVAL_FIELD_LIGHTING } from '#content/survivors/field-lighting.ts';
import { survivalGroundTexture, survivalPracticeTarget } from '#content/survivors/field-assets.ts';
import { slimeModel } from '#content/monsters/slime.ts';
import { monsterModelId, monsterModels } from '#content/monsters/monster-models.ts';
import { survivalStageOne } from '#content/survivors/survival-stage.ts';
import { provingGround } from '#content/terrain/proving-ground.ts';
import { terrainStatics as mapStatics } from '../terrain/terrain-statics.ts';
import type { MonsterKindId } from '#game/monsters/monster-kinds.ts';
import type { SurvivalRunView } from '#game/survivors/run/survival-run.ts';
import {
  survivalTerrain,
  survivalTerrainProps,
  terrainTint,
} from '#content/survivors/field-terrain.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { SURVIVAL_FIELD_SIZE } from '#game/survivors/field-movement.ts';
import type { PracticeEncounter } from '#game/survivors/practice-session.ts';
import { heroModelSpec, type HeroModelSource } from '../actors/hero-model.ts';
import { aimGuideDraws } from '../combat/aim-guide.ts';
import { combatEffectDraws } from '../combat/combat-effect-draws.ts';
import { combatAccentDraws } from '../combat/combat-accent-draws.ts';
import { createFxHomingSampler } from '../combat/effect-space.ts';
import { fuelGaugeDraws } from '../combat/fuel-gauge.ts';
import { healthBarLook } from '../combat/health-display.ts';
import { VEIL } from '@run-and-raid/engine-core/contract/veil.ts';
import { createVeil, type SightGrid } from '../vision/veil.ts';
import { battleLightingSpec } from '../rendering/battle-lighting-levels.ts';
import { survivalCameraLens } from './survival-camera.ts';
import {
  createSurvivalFrames,
  type SurvivalActorFrame,
  type SurvivalFrame,
  type SurvivalFrameInput,
  type SurvivalModels,
  type SurvivalSceneSource,
} from './survival-frame.ts';

/** The model ids of the survival stage. Nodes name them, and the asset report is keyed by them. */
export const SURVIVAL_HERO_MODEL = 'hero';
export const SURVIVAL_SLIME_MODEL = 'slime';

/**
 * The key of the custom draw for an engine's own combat effects, drawn from the match itself:
 * in Babylon the attack and hit effects, the hero's motion mixer and its attachments. Its
 * fallback is the same combat as primitives every driver draws.
 */
export const SURVIVAL_COMBAT_FX = 'survival.combat';

/** What a same-process `SURVIVAL_COMBAT_FX` implementation reads. */
export interface SurvivalCombatLocal {
  readonly source: SurvivalSceneSource;
  readonly state: SurvivalFrame;
}

const shadowInk = { color: '#152016', opacity: 0.55 };
const shadowRadius = 0.56;
const tellColor = '#ffac4d';
const tellThickness = 0.045;
const tellHeight = 0.045;

function hexRgb(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255] as const;
}

function terrainStatics(): StaticSpec[] {
  const { subdivisions, grass, path, edge, stone } = survivalTerrain;
  const side = subdivisions + 1;
  const turf = hexRgb(grass);
  const trail = hexRgb(path);
  const vertexColors: number[] = [];
  for (let index = 0; index < side * side; index++) {
    const { blend, shade } = terrainTint(
      ((index % side) / subdivisions - 0.5) * SURVIVAL_FIELD_SIZE,
      (Math.floor(index / side) / subdivisions - 0.5) * SURVIVAL_FIELD_SIZE,
    );
    for (let channel = 0; channel < 3; channel++)
      vertexColors.push((turf[channel]! + (trail[channel]! - turf[channel]!) * blend) * shade);
  }
  const props = [...survivalTerrainProps()];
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
      size: SURVIVAL_FIELD_SIZE,
      y: 0,
      subdivisions,
      vertexColors,
      texture: {
        url: survivalGroundTexture,
        asset: 'ground',
        repeat: SURVIVAL_FIELD_SIZE / survivalTerrain.repeatMetres,
      },
      receiveShadows: true,
    },
    {
      kind: 'ground',
      id: 'beyond field',
      size: survivalTerrain.outsideSize,
      y: survivalTerrain.outsideY,
      subdivisions: 1,
      color: edge,
      receiveShadows: false,
    },
    instances('scrub', edge),
    instances('stone', stone),
  ];
}

/** The survival field for a driver to prepare: lens, lights, ground, props and models. */
export function survivalStageSpec(
  hero: HeroId,
  encounter: PracticeEncounter,
  model: HeroModelSource,
): StageSpec {
  const half = SURVIVAL_FIELD_SIZE / 2;
  const { mapSize, frustumPadding, depthBias, normalBias, darkness } =
    SURVIVAL_FIELD_LIGHTING.shadow;
  const models: ModelSpec[] = [heroModelSpec(SURVIVAL_HERO_MODEL, hero, model)];
  if (encounter === 'slime')
    models.push({
      id: SURVIVAL_SLIME_MODEL,
      url: slimeModel.url,
      asset: 'slime',
      scale: slimeModel.scale,
    });
  if (encounter === 'run')
    for (const [kind, look] of Object.entries(monsterModels)) {
      // One instance for each monster of the kind that can stand on the field at once.
      const count = survivalStageOne.pool[kind as MonsterKindId] ?? 0;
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
    lens: survivalCameraLens,
    environment: {
      background: survivalTerrain.background,
      lighting: battleLightingSpec(SURVIVAL_FIELD_LIGHTING),
      shadow: {
        min: { x: -half, y: 0, z: -half },
        max: { x: half, y: 8, z: half },
        mapSize,
        frustumPadding,
        depthBias,
        normalBias,
        darkness,
      },
    },
    models,
    // The proving ground stands its ledges, walls and hazards on the meadow.
    statics: [...terrainStatics(), ...(encounter === 'terrain' ? mapStatics(provingGround) : [])],
  };
}

/** The clip tables and boxes the scene builder needs, from what the driver measured. */
export function survivalModels(report: AssetReport): SurvivalModels {
  const hero = report.models[SURVIVAL_HERO_MODEL];
  if (!hero) throw new Error('The stage did not report the hero model');
  const slime = report.models[SURVIVAL_SLIME_MODEL];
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

/**
 * What a run lays on the field: experience gems spinning above the grass, and the arena's
 * lightning, first as a ring that fills toward its strike and then as a bolt from the sky.
 */
function survivalRunDraws(run: SurvivalRunView, clock: number, state: SurvivalFrame): Draw[] {
  const draws: Draw[] = [];
  const seconds = state.seconds;
  for (const gem of run.gems) {
    const size = 0.16 + Math.min(0.2, gem.value * 0.03);
    const bob = 0.32 + Math.sin(seconds * 3 + gem.id) * 0.06;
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
          from: { x: a.x, y: 0.9, z: a.z },
          to: { x: b.x, y: 0.9, z: b.z },
          width: 0.09,
          ink: { color: '#c9f2ff', opacity: fade, blend: 'add' },
        });
      continue;
    }
    // A burst or a pulse: a ring that runs out to its reach and fades.
    const blast = flourish.kind === 'blast';
    draws.push({
      kind: 'ring',
      center: { x: flourish.x, y: 0.06, z: flourish.z },
      radius: flourish.radius * (0.35 + 0.65 * Math.min(1, age * 2)),
      thickness: 0.06,
      ink: { color: blast ? '#ffb15c' : '#ffe9a6', opacity: 0.9 * fade },
    });
    if (blast)
      draws.push({
        kind: 'sprite',
        center: { x: flourish.x, y: 0.6, z: flourish.z },
        width: flourish.radius * 1.6,
        height: flourish.radius * 1.6,
        rotation: 0,
        ink: { color: '#ff9a4a', opacity: 0.7 * fade, pattern: 'burst', blend: 'add' },
      });
  }
  for (const strike of run.strikes) {
    const { x, z, radius, warnedTick, strikeTick } = strike;
    if (clock < strikeTick) {
      // The warning: a rim and a fill growing from the centre to the rim as the strike nears.
      const charge = Math.max(0, Math.min(1, (clock - warnedTick) / (strikeTick - warnedTick)));
      draws.push(
        {
          kind: 'ring',
          center: { x, y: 0.05, z },
          radius,
          thickness: 0.05,
          ink: { color: lightningRim, opacity: 0.55 + charge * 0.4 },
        },
        {
          kind: 'disc',
          center: { x, y: 0.04, z },
          radius: radius * charge,
          ink: { color: lightningRim, opacity: 0.18 + charge * 0.2, blend: 'add' },
        },
      );
      continue;
    }
    // The strike: a bolt from the sky that fades, and a flash on the ground.
    const age = (clock - strikeTick) / 14;
    const fade = Math.max(0, 1 - age);
    const kinks = [0, 0.35, -0.3, 0.25, -0.15, 0];
    for (let index = 1; index < kinks.length; index++) {
      const top = 9 - (index - 1) * 1.8;
      const bottom = 9 - index * 1.8;
      draws.push({
        kind: 'beam',
        from: { x: x + kinks[index - 1]!, y: top, z },
        to: { x: x + kinks[index]!, y: Math.max(0, bottom), z },
        width: 0.14,
        ink: { color: lightningCore, opacity: fade, blend: 'add' },
      });
    }
    draws.push(
      {
        kind: 'sprite',
        center: { x, y: 0.4, z },
        width: radius * 2.4,
        height: radius * 2.4,
        rotation: 0,
        ink: { color: lightningRim, opacity: 0.8 * fade, pattern: 'burst', blend: 'add' },
      },
      {
        kind: 'ring',
        center: { x, y: 0.05, z },
        radius: radius * (1 + age * 0.3),
        thickness: 0.05,
        ink: { color: lightningCore, opacity: fade },
      },
    );
  }
  return draws;
}

function targetDraws({ position, hit, opacity = 1 }: SurvivalActorFrame): Draw[] {
  const { stand, face } = survivalPracticeTarget;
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
export function createSurvivalScene(
  source: SurvivalSceneSource,
  report: AssetReport,
  capabilities?: Pick<Capabilities, 'custom'>,
) {
  const models = survivalModels(report);
  const frames = createSurvivalFrames(source, models);
  const ownEffects = capabilities?.custom.includes(SURVIVAL_COMBAT_FX) ?? false;
  // A driver that lays the fog over the ground draws it in the scene; others get the screen layer.
  const drawsVeil = capabilities?.custom.includes(VEIL) ?? false;
  let veil: ({ grid: SightGrid; radius: number } & ReturnType<typeof createVeil>) | null = null;
  const homing = createFxHomingSampler((runner, fraction) =>
    source.positionAfter(runner, fraction),
  );
  // A frame is a full snapshot, so an actor that keeps its facing still sends it.
  const yaws: number[] = [];

  return (input: SurvivalFrameInput): { frame: Frame; state: SurvivalFrame } => {
    const built = frames(input);
    const sight = source.vision && source.sight;
    const veiled = drawsVeil && !!sight;
    // The scene's own fog replaces the screen layer.
    const state: SurvivalFrame = veiled ? { ...built, fog: undefined } : built;
    const nodes: NodeFrame[] = [];
    const draws: Draw[] = [];
    for (const actor of state.actors) {
      const { slot, kind, visible, position } = actor;
      if (actor.yaw !== undefined) yaws[slot] = actor.yaw;
      if (kind === 'target') {
        if (visible) draws.push(...targetDraws(actor));
      } else
        nodes.push({
          id: slot,
          model: actor.model ?? (kind === 'hero' ? SURVIVAL_HERO_MODEL : SURVIVAL_SLIME_MODEL),
          visible,
          position,
          yaw: yaws[slot] ?? 0,
          ...(actor.pose && { pose: actor.pose.layers }),
          ...(actor.opacity !== undefined && { opacity: actor.opacity }),
        });
      if (actor.shadow)
        draws.push({
          kind: 'blob',
          center: { x: position.x, y: (actor.ground ?? 0) + 0.015, z: position.z },
          radius: shadowRadius,
          ink:
            actor.opacity === undefined
              ? shadowInk
              : { ...shadowInk, opacity: shadowInk.opacity * actor.opacity },
        });
      if (actor.bar && visible && actor.vitals.hp > 0) {
        const anchor = { x: position.x, y: position.y + actor.barHeight, z: position.z };
        const { width, thickness } = actor.bar;
        draws.push({
          kind: 'bar',
          anchor,
          width,
          thickness,
          ...healthBarLook(actor.vitals, actor.bar.ally),
        });
        if (actor.fuel !== undefined)
          draws.push(...fuelGaugeDraws(anchor, width, thickness, actor.fuel, state.camera));
      }
    }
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
      // A shot flying through ground the player's side does not see is not shown.
      if (state.sees && !state.sees(x, z)) continue;
      draws.push({
        kind: 'shape',
        shape: 'sphere',
        center: { x, y: shot.height ?? 1, z },
        size: { x: 0.36, y: 0.36, z: 0.36 },
        yaw: 0,
        ink: { color: tellColor, opacity: 1 },
      });
    }
    if (source.run)
      draws.push(...survivalRunDraws(source.run, source.combatView.tick + state.subtick, state));
    if (state.aim) {
      const { origin } = state.aim;
      const caster = source.combatView.runners.find(({ x, z }) => x === origin.x && z === origin.z);
      const target =
        typeof state.aim.target === 'number' ? state.actors[state.aim.target]?.position : undefined;
      draws.push(
        ...aimGuideDraws(
          state.aim,
          caster && state.actors[caster.slot]?.position,
          target,
          state.groundAt,
        ),
      );
    }
    const local: SurvivalCombatLocal = { source, state };
    const effects = {
      view: source.combatView,
      subtick: state.subtick,
      positions: state.actors.map(({ position }) => position),
      height: (slot: number) => state.actors[slot]?.position.y ?? 0,
      facing: (slot: number) => yaws[slot],
      camera: state.camera,
      reducedMotion: state.reducedMotion,
      homing,
    };
    const fallback = ownEffects ? [] : combatEffectDraws(effects);
    draws.push({ kind: 'custom', key: SURVIVAL_COMBAT_FX, params: null, fallback, local });
    // Accents are plain draws on the frame: every renderer draws them the same.
    draws.push(...combatAccentDraws(effects));
    if (veiled) {
      if (veil?.grid !== sight || veil.radius !== source.vision!.radius)
        veil = {
          grid: sight,
          radius: source.vision!.radius,
          ...createVeil(sight, source.vision!.radius),
        };
      const team = source.combatView.runners[source.playerSlot]?.team;
      // The eyes stand where their bodies are drawn, so the edge of sight moves smoothly.
      const eyes = source.combatView.runners
        .filter((r) => r.team === team && !r.respawn)
        .map((r) => state.actors[r.slot]?.position ?? r);
      draws.push(veil.draw(eyes, state.dt, state.reducedMotion));
    }
    return { frame: { camera: state.camera, nodes, draws }, state };
  };
}
