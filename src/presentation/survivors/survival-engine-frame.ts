import type { CombatAim } from '#game/combat/combat-state.ts';
import { SURVIVAL_FIELD_SIZE } from '#game/survivors/field-movement.ts';
import { heroBodyScale, heroRigScale } from '#content/characters/catalogs/hero-scale.ts';
import { SURVIVAL_FIELD_LIGHTING } from '#content/survivors/field-lighting.ts';
import { slimeHeadHeight, survivalSlimeModel } from '#content/survivors/field-assets.ts';
import { slime } from '#game/survivors/slime.ts';
import {
  survivalTerrain,
  survivalTerrainProps,
  terrainTint,
} from '#content/survivors/field-terrain.ts';
import { survivalCameraLens } from './survival-camera.ts';
import { battleLightingLevels } from '../rendering/battle-lighting-levels.ts';
import type { MotionClips } from '../actors/combat-motion.ts';
import { LayeredPoseResolver, type ClipSample } from '../actors/layered-pose.ts';
import { aimFlight, aimGuideStyle, aimPolylines } from '../combat/aim-guide.ts';
import {
  createSurvivalSceneFrames,
  type SurvivalSceneFrame,
  type SurvivalSceneInput,
  type SurvivalSceneSource,
} from './survival-scene-frame.ts';

/** Hero GLB units to metres, as Babylon's rig applies them. */
export const ENGINE_HERO_SCALE = heroBodyScale * heroRigScale;

/**
 * Static field description for engines that build the survival stage from shared content.
 * `strength` is the graphics strength from 0 to 1; the web default "weak" is 0.3.
 */
export function survivalEngineStage(strength = 0.3, toneMapping = false) {
  const { subdivisions } = survivalTerrain;
  const side = subdivisions + 1;
  return {
    fieldSize: SURVIVAL_FIELD_SIZE,
    outsideSize: survivalTerrain.outsideSize,
    outsideY: survivalTerrain.outsideY,
    lens: survivalCameraLens,
    aimPolylines,
    heroScale: ENGINE_HERO_SCALE,
    slimeScale: survivalSlimeModel.scale,
    subdivisions,
    groundRepeat: SURVIVAL_FIELD_SIZE / survivalTerrain.repeatMetres,
    terrain: Array.from({ length: side * side }, (_, index) =>
      terrainTint(
        ((index % side) / subdivisions - 0.5) * SURVIVAL_FIELD_SIZE,
        (Math.floor(index / side) / subdivisions - 0.5) * SURVIVAL_FIELD_SIZE,
      ),
    ),
    grassColor: survivalTerrain.grass,
    pathColor: survivalTerrain.path,
    stoneColor: survivalTerrain.stone,
    scrubColor: survivalTerrain.edge,
    props: [...survivalTerrainProps()],
    lighting: {
      fill: SURVIVAL_FIELD_LIGHTING.fill,
      sun: SURVIVAL_FIELD_LIGHTING.sun,
      enhanced: SURVIVAL_FIELD_LIGHTING.enhanced,
      shadowDarkness: SURVIVAL_FIELD_LIGHTING.shadow.darkness,
      levels: battleLightingLevels(SURVIVAL_FIELD_LIGHTING, strength),
      toneMapping,
    },
  };
}

const TARGET_HEAD_HEIGHT = 1.925;
const none: ClipSample = { clip: '', seconds: 0, loop: false };

/** Matches Babylon's take transition so engines that sample clips by hand blend alike. */
export const ENGINE_POSE_TRANSITION = 0.1;

/**
 * Flat frame for engines that read JSON, such as Unity's JsonUtility. Every field is always
 * present; an empty clip or zero weight means the layer is unused.
 */
export function createSurvivalEngineFrames(
  source: SurvivalSceneSource,
  models: { hero: MotionClips; heroHeight: number; slime?: MotionClips },
) {
  const scene = createSurvivalSceneFrames(source, models);
  const resolvers = new Map<number, LayeredPoseResolver>();
  const resolver = (slot: number, clips: MotionClips) => {
    let value = resolvers.get(slot);
    if (!value)
      resolvers.set(slot, (value = new LayeredPoseResolver(clips, ENGINE_POSE_TRANSITION)));
    return value;
  };

  return (input: SurvivalSceneInput & { dt: number; aim?: CombatAim | null }) => {
    const frame: SurvivalSceneFrame = scene(input);
    const aim = input.aim ? aimGuideStyle(input.aim) : undefined;
    const flight = input.aim ? aimFlight(input.aim) : undefined;
    return {
      camera: frame.camera,
      actors: frame.actors.map(({ slot, kind, visible, position, yaw, playback, vitals, hit }) => {
        const clips = kind === 'hero' ? models.hero : models.slime;
        const pose =
          playback && clips && visible
            ? resolver(slot, clips).resolve(playback, input.dt)
            : undefined;
        return {
          slot,
          kind,
          visible,
          position,
          yaw: yaw ?? 0,
          hasYaw: yaw !== undefined,
          body: pose?.body ?? none,
          legs: pose?.legs ?? none,
          fade: pose?.fade
            ? { ...pose.fade.from, weight: pose.fade.weight, legs: pose.fade.legs }
            : { ...none, weight: 0, legs: false },
          hp: vitals.hp,
          barrier: vitals.barrier,
          max: vitals.max,
          hit,
          // Bar sizes follow the Three view; heights follow Babylon's head anchors.
          ally: kind === 'hero',
          barHeight:
            kind === 'hero'
              ? models.heroHeight + 0.31
              : kind === 'slime'
                ? slimeHeadHeight
                : TARGET_HEAD_HEIGHT,
          barWidth: kind === 'hero' ? 1.48 : 1.1,
          barThickness: kind === 'hero' ? 0.22 : 0.16,
        };
      }),
      tell: frame.tell
        ? {
            x: frame.tell.position.x,
            z: frame.tell.position.z,
            opacity: frame.tell.opacity,
            radius: slime.reach,
          }
        : { x: 0, z: 0, opacity: 0, radius: slime.reach },
      aim: {
        color: aim?.color ?? '',
        lines: aim?.lines ?? [],
        rings: aim
          ? [aim.extent, aim.footprint, aim.field].flatMap((ring) =>
              ring ? [{ x: ring.point.x, z: ring.point.z, radius: ring.radius }] : [],
            )
          : [],
        line:
          flight && input.aim
            ? {
                x: input.aim.origin.x,
                z: input.aim.origin.z,
                yaw: flight.yaw,
                distance: flight.distance,
              }
            : { x: 0, z: 0, yaw: 0, distance: 0 },
      },
    };
  };
}

export type SurvivalEngineFrame = ReturnType<ReturnType<typeof createSurvivalEngineFrames>>;
