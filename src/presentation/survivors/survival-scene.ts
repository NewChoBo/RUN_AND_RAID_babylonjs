import type { Capabilities } from '@run-and-raid/engine-core/contract/driver.ts';
import type {
  Draw,
  Frame,
  NodeFrame,
  PoseLayer,
} from '@run-and-raid/engine-core/contract/frame.ts';
import type { AssetReport } from '@run-and-raid/engine-core/contract/report.ts';
import type { ModelSpec, StageSpec, StaticSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import { clipTable } from '@run-and-raid/engine-core/runtime/clips.ts';
import { SURVIVAL_FIELD_LIGHTING } from '#content/survivors/field-lighting.ts';
import {
  survivalGroundTexture,
  survivalPracticeTarget,
  survivalSlimeModel,
} from '#content/survivors/field-assets.ts';
import {
  survivalTerrain,
  survivalTerrainProps,
  terrainTint,
} from '#content/survivors/field-terrain.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { SURVIVAL_FIELD_SIZE } from '#game/survivors/field-movement.ts';
import type { PracticeEncounter } from '#game/survivors/practice-session.ts';
import { heroLegMask } from '../actors/hero-rig.ts';
import type { LayeredPose } from '../actors/layered-pose.ts';
import { aimGuideDraws } from '../combat/aim-guide.ts';
import { combatEffectDraws } from '../combat/combat-effect-draws.ts';
import { createFxHomingSampler } from '../combat/effect-space.ts';
import { healthBarLook } from '../combat/health-display.ts';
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

/** The `ModelSpec.finish` key for a hero model: its materials, size and stand-in equipment. */
export const HERO_MODEL_FINISH = 'hero';

/** Parameters of the `HERO_MODEL_FINISH` step. */
export interface HeroModelFinish {
  readonly hero: HeroId;
  readonly outfit: string | null;
  /** Whether the model carries its own materials and weapons. */
  readonly authored: boolean;
}

/** Where the host found the hero's model. */
export interface SurvivalHeroModel {
  readonly url: string;
  readonly outfitId?: string;
  readonly authored: boolean;
  /** The take a model without a `run` clip loops while moving. */
  readonly loop?: string;
  /** The takes the model is authored to play. Every take when absent. */
  readonly clips?: readonly string[];
}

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
  model: SurvivalHeroModel,
): StageSpec {
  const half = SURVIVAL_FIELD_SIZE / 2;
  const { mapSize, frustumPadding, depthBias, normalBias, darkness } =
    SURVIVAL_FIELD_LIGHTING.shadow;
  const finish: HeroModelFinish = {
    hero,
    outfit: model.outfitId ?? null,
    authored: model.authored,
  };
  const models: ModelSpec[] = [
    {
      id: SURVIVAL_HERO_MODEL,
      url: model.url,
      asset: hero,
      scale: 1,
      ...(model.clips && { takes: model.clips }),
      // Earlier models exported the death take as `fall`.
      aliases: { death: 'fall', ...(model.loop && model.loop !== 'run' && { run: model.loop }) },
      masks: { legs: heroLegMask },
      finish: { key: HERO_MODEL_FINISH, params: { ...finish } },
    },
  ];
  if (encounter === 'slime')
    models.push({
      id: SURVIVAL_SLIME_MODEL,
      url: survivalSlimeModel.url,
      asset: 'slime',
      scale: survivalSlimeModel.scale,
    });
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
    statics: terrainStatics(),
  };
}

/** The clip tables and boxes the scene builder needs, from what the driver measured. */
export function survivalModels(report: AssetReport): SurvivalModels {
  const hero = report.models[SURVIVAL_HERO_MODEL];
  if (!hero) throw new Error('The stage did not report the hero model');
  const slime = report.models[SURVIVAL_SLIME_MODEL];
  return {
    hero: clipTable(hero.clips),
    heroHeight: hero.box.head,
    slime: slime && clipTable(slime.clips),
    boxes: { hero: hero.box, slime: slime?.box },
  };
}

/**
 * Pose layers for a resolved pose. The fading take goes underneath, the current take blends
 * over it, and the stride owns the legs. A stride that carried on under a new take keeps the
 * legs out of the fade.
 */
export function poseLayers({ body, legs, fade }: LayeredPose): PoseLayer[] {
  const layers: PoseLayer[] = [];
  if (fade) layers.push({ ...fade.from, weight: 1 });
  layers.push({ ...body, weight: fade ? fade.weight : 1 });
  if (legs) layers.push({ ...legs, weight: 1, mask: 'legs' });
  else if (fade && !fade.legs) layers.push({ ...body, weight: 1, mask: 'legs' });
  return layers;
}

function targetDraws({ position, hit }: SurvivalActorFrame): Draw[] {
  const { stand, face } = survivalPracticeTarget;
  return [
    {
      kind: 'shape',
      shape: 'cylinder',
      center: { x: position.x, y: position.y + stand.height / 2, z: position.z },
      size: { x: stand.radius * 2, y: stand.height, z: stand.radius * 2 },
      yaw: 0,
      ink: { color: stand.color, opacity: 1 },
    },
    {
      kind: 'shape',
      shape: 'sphere',
      center: { x: position.x, y: position.y + face.centre, z: position.z },
      size: { x: face.diameter, y: face.diameter, z: face.diameter * face.depthScale },
      yaw: 0,
      ink: { color: hit ? face.hitColor : face.color, opacity: 1 },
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
  const homing = createFxHomingSampler((runner, fraction) =>
    source.positionAfter(runner, fraction),
  );
  // A frame is a full snapshot, so an actor that keeps its facing still sends it.
  const yaws: number[] = [];

  return (input: SurvivalFrameInput): { frame: Frame; state: SurvivalFrame } => {
    const state = frames(input);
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
          model: kind === 'hero' ? SURVIVAL_HERO_MODEL : SURVIVAL_SLIME_MODEL,
          visible,
          position,
          yaw: yaws[slot] ?? 0,
          ...(actor.pose && { pose: poseLayers(actor.pose) }),
        });
      if (actor.shadow)
        draws.push({
          kind: 'blob',
          center: { x: position.x, y: 0.015, z: position.z },
          radius: shadowRadius,
          ink: shadowInk,
        });
      if (actor.bar && visible && actor.vitals.hp > 0)
        draws.push({
          kind: 'bar',
          anchor: { x: position.x, y: position.y + actor.barHeight, z: position.z },
          width: actor.bar.width,
          thickness: actor.bar.thickness,
          ...healthBarLook(actor.vitals, actor.bar.ally),
        });
    }
    if (state.tell)
      draws.push({
        kind: 'ring',
        center: { ...state.tell.position, y: tellHeight },
        radius: state.tell.radius,
        thickness: tellThickness,
        ink: { color: tellColor, opacity: state.tell.opacity },
      });
    if (state.aim) draws.push(...aimGuideDraws(state.aim));
    const local: SurvivalCombatLocal = { source, state };
    const fallback = ownEffects
      ? []
      : combatEffectDraws({
          view: source.combatView,
          subtick: state.subtick,
          positions: state.actors.map(({ position }) => position),
          height: (slot) => (slot === source.playerSlot ? state.actors[slot]!.position.y : 0),
          camera: state.camera,
          reducedMotion: state.reducedMotion,
          homing,
        });
    draws.push({ kind: 'custom', key: SURVIVAL_COMBAT_FX, params: null, fallback, local });
    return { frame: { camera: state.camera, nodes, draws }, state };
  };
}
