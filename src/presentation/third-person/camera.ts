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

function spring(value: number, velocity: number, target: number, dt: number) {
  const error = value - target;
  const change = velocity + followFrequency * error;
  const decay = Math.exp(-followFrequency * dt);
  return {
    value: target + (error + change * dt) * decay,
    velocity: (velocity - followFrequency * change * dt) * decay,
  };
}

/** Follow the body with a damped pivot while applying mouse look directly to the view axis. */
export function createThirdPersonCamera(initialShoulder: Shoulder = 1) {
  let pivot: Vec3 | undefined;
  let velocity = { x: 0, y: 0, z: 0 };
  let shoulder = initialShoulder * hipShoulder;
  let distance = hipDistance;
  let clearance: number | undefined;

  return (
    yaw: number,
    pitch = initialPitch,
    side: Shoulder = initialShoulder,
    aiming = false,
  ): FieldLook => ({
    camera(position, height, feet, blocked, dt = 0) {
      const anchor = { ...position, y: feet + height + 0.1 };
      const snap =
        !pivot ||
        dt <= 0 ||
        Math.hypot(pivot.x - anchor.x, pivot.y - anchor.y, pivot.z - anchor.z) > 3;
      const targetDistance = aiming ? adsDistance : hipDistance;
      const targetShoulder = side * (aiming ? adsShoulder : hipShoulder);
      if (snap || !pivot) {
        pivot = anchor;
        velocity = { x: 0, y: 0, z: 0 };
        shoulder = targetShoulder;
        distance = targetDistance;
      } else {
        const x = spring(pivot.x, velocity.x, anchor.x, dt);
        const y = spring(pivot.y, velocity.y, anchor.y, dt);
        const z = spring(pivot.z, velocity.z, anchor.z, dt);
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
