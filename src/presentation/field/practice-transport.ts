// What crosses the bridge to hosts that read JSON, such as Unity: the stage description, sent
// once, and each practice frame flattened.
import { OPEN_FIELD_SIZE } from '#game/session/field-movement.ts';
import { heroBodyScale, heroRigScale } from '#content/characters/catalogs/hero-scale.ts';
import { FIELD_LIGHTING } from '#content/terrain/field-lighting.ts';
import { slimeModel } from '#content/monsters/slime.ts';
import { openFieldTerrain, openFieldProps, terrainTint } from '#content/terrain/open-field.ts';
import { practiceCameraLens } from './practice-camera.ts';
import { battleLightingLevels } from '../rendering/battle-lighting-levels.ts';
import type { ClipSample } from '../actors/layered-pose.ts';
import { aimFlight, aimGuideStyle, aimPolylines } from '../combat/aim/aim-guide.ts';
import type { PracticeFrame } from './practice-frame.ts';

/** Hero GLB units to metres, as Babylon's rig applies them. */
export const ENGINE_HERO_SCALE = heroBodyScale * heroRigScale;

/**
 * Static field description for engines that build the practice stage from shared content.
 * `strength` is the graphics strength from 0 to 1; the web default "weak" is 0.3.
 */
export function practiceEngineStage(strength = 0.3, toneMapping = false) {
  const { subdivisions } = openFieldTerrain;
  const side = subdivisions + 1;
  return {
    fieldSize: OPEN_FIELD_SIZE,
    outsideSize: openFieldTerrain.outsideSize,
    outsideY: openFieldTerrain.outsideY,
    lens: practiceCameraLens,
    aimPolylines,
    heroScale: ENGINE_HERO_SCALE,
    slimeScale: slimeModel.scale,
    subdivisions,
    groundRepeat: OPEN_FIELD_SIZE / openFieldTerrain.repeatMetres,
    terrain: Array.from({ length: side * side }, (_, index) =>
      terrainTint(
        ((index % side) / subdivisions - 0.5) * OPEN_FIELD_SIZE,
        (Math.floor(index / side) / subdivisions - 0.5) * OPEN_FIELD_SIZE,
      ),
    ),
    grassColor: openFieldTerrain.grass,
    pathColor: openFieldTerrain.path,
    stoneColor: openFieldTerrain.stone,
    scrubColor: openFieldTerrain.edge,
    props: [...openFieldProps()],
    lighting: {
      fill: FIELD_LIGHTING.fill,
      sun: FIELD_LIGHTING.sun,
      enhanced: FIELD_LIGHTING.enhanced,
      shadowDarkness: FIELD_LIGHTING.shadow.darkness,
      levels: battleLightingLevels(FIELD_LIGHTING, strength),
      toneMapping,
    },
  };
}

const none: ClipSample = { clip: '', seconds: 0, loop: false };

/**
 * Flatten a practice frame for hosts whose JSON reader has no optional fields or unions, such as
 * Unity's JsonUtility. Every field is always present; an empty clip or zero weight means the
 * layer is unused.
 */
export function encodePracticeFrame(frame: PracticeFrame) {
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
