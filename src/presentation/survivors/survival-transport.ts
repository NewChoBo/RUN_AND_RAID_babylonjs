// What crosses the bridge to hosts that read JSON, such as Unity: the stage description, sent
// once, and each survival frame flattened.
import { SURVIVAL_FIELD_SIZE } from '#game/survivors/field-movement.ts';
import { heroBodyScale, heroRigScale } from '#content/characters/catalogs/hero-scale.ts';
import { SURVIVAL_FIELD_LIGHTING } from '#content/survivors/field-lighting.ts';
import { survivalSlimeModel } from '#content/survivors/field-assets.ts';
import {
  survivalTerrain,
  survivalTerrainProps,
  terrainTint,
} from '#content/survivors/field-terrain.ts';
import { survivalCameraLens } from './survival-camera.ts';
import { battleLightingLevels } from '../rendering/battle-lighting-levels.ts';
import type { ClipSample } from '../actors/layered-pose.ts';
import { aimFlight, aimGuideStyle, aimPolylines } from '../combat/aim-guide.ts';
import type { SurvivalFrame } from './survival-frame.ts';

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

const none: ClipSample = { clip: '', seconds: 0, loop: false };

/**
 * Flatten a survival frame for hosts whose JSON reader has no optional fields or unions, such as
 * Unity's JsonUtility. Every field is always present; an empty clip or zero weight means the
 * layer is unused.
 */
export function encodeSurvivalFrame(frame: SurvivalFrame) {
  const aim = frame.aim ? aimGuideStyle(frame.aim) : undefined;
  const flight = frame.aim ? aimFlight(frame.aim) : undefined;
  return {
    camera: frame.camera,
    actors: frame.actors.map(
      ({ slot, kind, visible, position, yaw, pose, vitals, hit, ...rest }) => ({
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
        ally: rest.bar?.ally ?? false,
        barHeight: rest.barHeight,
        barWidth: rest.bar?.width ?? 0,
        barThickness: rest.bar?.thickness ?? 0,
      }),
    ),
    tell: frame.tell
      ? {
          x: frame.tell.position.x,
          z: frame.tell.position.z,
          opacity: frame.tell.opacity,
          radius: frame.tell.radius,
        }
      : { x: 0, z: 0, opacity: 0, radius: 0 },
    aim: {
      color: aim?.color ?? '',
      lines: aim?.lines ?? [],
      rings: aim
        ? [aim.extent, aim.footprint, aim.field].flatMap((ring) =>
            ring ? [{ x: ring.point.x, z: ring.point.z, radius: ring.radius }] : [],
          )
        : [],
      line:
        flight && frame.aim
          ? {
              x: frame.aim.origin.x,
              z: frame.aim.origin.z,
              yaw: flight.yaw,
              distance: flight.distance,
            }
          : { x: 0, z: 0, yaw: 0, distance: 0 },
    },
  };
}

export type SurvivalTransportFrame = ReturnType<typeof encodeSurvivalFrame>;
