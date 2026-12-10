import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { FieldLook } from '../actors/field-look.ts';

export type Shoulder = -1 | 1;
export const initialPitch = -0.17;

export function thirdPersonDirection(right: number, forward: number, yaw: number) {
  const x = Math.sin(yaw),
    z = Math.cos(yaw);
  return { x: x * forward + z * right, z: z * forward - x * right };
}

export function clampPitch(pitch: number) {
  return Math.max(-1.22, Math.min(1.22, pitch));
}

const hipDistance = 4.25;
const adsDistance = 2.55;
const hipShoulder = 0.9;
const adsShoulder = 0.66;
const collisionMargin = 0.28;
const followFrequency = 24;
/**
 * The pivot rises and falls more slowly than it moves across the ground, so a jump lifts the
 * hero up the screen instead of throwing the whole world down and back up.
 */
const riseFrequency = 7;
/**
 * Past this vertical trail the pivot spring stiffens by one `riseFrequency` per `riseStiffening`
 * metres, so a double jump or a leaping skill stays on screen without a sudden stop.
 */
const riseLag = 1.5;
const riseStiffening = 0.5;
/** A body that moves further than this between two frames has been placed, not moved. */
const teleportMetres = 3;

/** How far the wheel can pull the camera in or push it out, as a share of the usual distance. */
export const zoomRange = [0.7, 1.8] as const;

export function clampZoom(zoom: number) {
  return Math.max(zoomRange[0], Math.min(zoomRange[1], zoom));
}

function interpolate(from: Vec3, to: Vec3, amount: number): Vec3 {
  return {
    x: from.x + (to.x - from.x) * amount,
    y: from.y + (to.y - from.y) * amount,
    z: from.z + (to.z - from.z) * amount,
  };
}

function damp(value: number, target: number, rate: number, dt: number) {
  return target + (value - target) * Math.exp(-rate * dt);
}

function spring(value: number, velocity: number, target: number, dt: number, frequency: number) {
  const error = value - target;
  const change = velocity + frequency * error;
  const decay = Math.exp(-frequency * dt);
  return {
    value: target + (error + change * dt) * decay,
    velocity: (velocity - frequency * change * dt) * decay,
  };
}

export interface ThirdPersonView {
  readonly yaw: number;
  /** `initialPitch` when absent. */
  readonly pitch?: number;
  readonly side?: Shoulder;
  readonly aiming?: boolean;
  /** The share of the usual distance the player has wheeled the camera to; 1 when absent. */
  readonly zoom?: number;
}

/** Follow the body with a damped pivot while applying mouse look directly to the view axis. */
export function createThirdPersonCamera(initialShoulder: Shoulder = 1) {
  let pivot: Vec3 | undefined;
  let body: Vec3 | undefined;
  let velocity = { x: 0, y: 0, z: 0 };
  let shoulder = initialShoulder * hipShoulder;
  let distance = hipDistance;
  let clearance: number | undefined;

  return ({
    yaw,
    pitch = initialPitch,
    side = initialShoulder,
    aiming = false,
    zoom = 1,
  }: ThirdPersonView): FieldLook => ({
    camera(position, height, feet, blocked, dt = 0) {
      const anchor = { ...position, y: feet + height + 0.1 };
      // Only a body placed somewhere new cuts the camera; a fast jump or fall is followed.
      const snap =
        !pivot ||
        !body ||
        dt <= 0 ||
        Math.hypot(body.x - anchor.x, body.y - anchor.y, body.z - anchor.z) > teleportMetres;
      body = anchor;
      const targetDistance = (aiming ? adsDistance : hipDistance) * clampZoom(zoom);
      const targetShoulder = side * (aiming ? adsShoulder : hipShoulder);
      if (snap || !pivot) {
        pivot = anchor;
        velocity = { x: 0, y: 0, z: 0 };
        shoulder = targetShoulder;
        distance = targetDistance;
      } else {
        const x = spring(pivot.x, velocity.x, anchor.x, dt, followFrequency);
        const trail = Math.max(0, Math.abs(pivot.y - anchor.y) - riseLag);
        const rise = riseFrequency * (1 + trail / riseStiffening);
        const y = spring(pivot.y, velocity.y, anchor.y, dt, rise);
        const z = spring(pivot.z, velocity.z, anchor.z, dt, followFrequency);
        pivot = { x: x.value, y: y.value, z: z.value };
        velocity = { x: x.velocity, y: y.velocity, z: z.velocity };
        shoulder = damp(shoulder, targetShoulder, 16, dt);
        distance = damp(distance, targetDistance, 17, dt);
      }
      const forward = thirdPersonDirection(0, Math.cos(pitch), yaw);
      const right = thirdPersonDirection(shoulder, 0, yaw);
      const direction = { ...forward, y: Math.sin(pitch) };
      const desired = {
        x: pivot.x + right.x - direction.x * distance,
        y: pivot.y - direction.y * distance,
        z: pivot.z + right.z - direction.z * distance,
      };
      // Pull along the entire boom, including its lateral offset, so either shoulder clears cover.
      const boom = Math.hypot(desired.x - anchor.x, desired.y - anchor.y, desired.z - anchor.z);
      const end = interpolate(anchor, desired, 1 + collisionMargin / Math.max(0.01, boom));
      const obstructed = (amount: number) => {
        const eye = interpolate(anchor, end, amount);
        return eye.y < feet + 0.25 || blocked?.(anchor, eye);
      };
      let safe = 1;
      if (obstructed(safe)) {
        let near = 0;
        for (let i = 0; i < 10; i++) {
          const mid = (near + safe) / 2;
          if (obstructed(mid)) safe = mid;
          else near = mid;
        }
        safe = near;
      }
      const clearDistance = safe * (boom + collisionMargin);
      const reach = Math.min(1, clearDistance / Math.max(0.01, boom));
      const target = Math.max(
        0,
        Math.min(1, (clearDistance - collisionMargin) / Math.max(0.01, boom)),
      );
      clearance =
        snap || clearance === undefined
          ? target
          : Math.min(reach, damp(clearance, target, target < clearance ? 28 : 9, dt));
      const eye = interpolate(anchor, desired, clearance);
      return {
        eye,
        look: {
          x: eye.x + direction.x * 8,
          y: eye.y + direction.y * 8,
          z: eye.z + direction.z * 8,
        },
      };
    },
  });
}
