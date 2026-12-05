import type { CameraPose, PerspectiveLens } from '@run-and-raid/engine-core/camera.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';

const offset = { x: -7, y: 13, z: -11 } as const;
export const survivalCameraLens = { fov: 0.68, near: 0.2, far: 100 } satisfies PerspectiveLens;

const length = Math.hypot(offset.x, offset.z);
const forwardX = -offset.x / length;
const forwardZ = -offset.z / length;

export function survivalCameraPose(
  { x, z }: { x: number; z: number },
  modelHeight: number,
  /** Height of the ground the hero stands on: the camera rises onto platforms with it. */
  floor = 0,
): CameraPose {
  const y = floor + modelHeight * 0.42;
  return {
    look: { x, y, z },
    eye: { x: x + offset.x, y: y + offset.y, z: z + offset.z },
  };
}

export function survivalFieldDirection(right: number, up: number) {
  return { x: forwardZ * right + forwardX * up, z: forwardZ * up - forwardX * right };
}

/**
 * Where a third-person camera looks: `yaw` turns it about the vertical as a body's yaw does, from
 * +Z towards +X, and `pitch` tips it up (positive) or down. `shoulder` sets the camera over the
 * hero's left (-1) or right (1) shoulder, or behind its head (0).
 */
export interface SurvivalLook {
  readonly yaw: number;
  readonly pitch: number;
  readonly shoulder: -1 | 0 | 1;
}

/** The yaw the quarter view looks along: a third-person look starts from it. */
export const quarterViewYaw = Math.atan2(forwardX, forwardZ);
/** How far the pitch of a third-person look may tip down or up. */
export const thirdPersonPitch = { min: -1.1, max: 0.6 } as const;

const thirdPerson = {
  /** Metres behind the pivot. */
  distance: 5.6,
  /** Metres to the side of the head for a shoulder view. */
  side: 0.7,
  /** Height of the pivot above the ground the hero stands on, as a share of the model height. */
  pivot: 0.92,
  /** The camera never comes closer to the pivot than this, even against a wall. */
  nearest: 0.9,
  /** How far ahead the camera looks, so the crosshair sits over what the hero aims at. */
  reach: 30,
};

/**
 * A camera behind and over the shoulder of the hero, looking along `look`. `blocked` pulls it in
 * front of whatever stands between the hero and the camera, so a wall never hides the hero.
 */
export function survivalThirdPersonPose(
  { x, z }: { x: number; z: number },
  modelHeight: number,
  floor: number,
  look: SurvivalLook,
  blocked?: (from: Vec3, to: Vec3) => boolean,
): CameraPose {
  const pitch = Math.max(thirdPersonPitch.min, Math.min(thirdPersonPitch.max, look.pitch));
  const ahead = { x: Math.sin(look.yaw), z: Math.cos(look.yaw) };
  const right = { x: ahead.z, z: -ahead.x };
  const pivot = {
    x: x + right.x * thirdPerson.side * look.shoulder,
    y: floor + modelHeight * thirdPerson.pivot,
    z: z + right.z * thirdPerson.side * look.shoulder,
  };
  const along = { x: ahead.x * Math.cos(pitch), y: Math.sin(pitch), z: ahead.z * Math.cos(pitch) };
  const at = (distance: number) => ({
    x: pivot.x - along.x * distance,
    y: pivot.y - along.y * distance,
    z: pivot.z - along.z * distance,
  });
  let distance = thirdPerson.distance;
  if (blocked?.(pivot, at(distance))) {
    // Halve towards the nearest clear distance a few times: close enough to hide no wall.
    let clear = thirdPerson.nearest,
      wall = distance;
    for (let i = 0; i < 6; i++) {
      const mid = (clear + wall) / 2;
      if (blocked(pivot, at(mid))) wall = mid;
      else clear = mid;
    }
    distance = clear;
  }
  return {
    eye: at(distance),
    look: {
      x: pivot.x + along.x * thirdPerson.reach,
      y: pivot.y + along.y * thirdPerson.reach,
      z: pivot.z + along.z * thirdPerson.reach,
    },
  };
}

/**
 * A movement or aim direction given on the screen (`right`, `up`) as a direction on the ground:
 * for the quarter view's fixed camera, or for a third-person camera turned to `yaw`.
 */
export function survivalViewDirection(right: number, up: number, yaw?: number) {
  if (yaw === undefined) return survivalFieldDirection(right, up);
  const ahead = { x: Math.sin(yaw), z: Math.cos(yaw) };
  return { x: ahead.x * up + ahead.z * right, z: ahead.z * up - ahead.x * right };
}
