import type { FieldLook } from '../actors/field-look.ts';

export function thirdPersonDirection(right: number, forward: number, yaw: number) {
  const x = Math.sin(yaw),
    z = Math.cos(yaw);
  return { x: x * forward + z * right, z: z * forward - x * right };
}

export const initialPitch = -0.17;
export function clampPitch(pitch: number) {
  return Math.max(-1.22, Math.min(1.22, pitch));
}

/** The hero and camera share a heading, including when strafing or backing up. */
export function behindHero(yaw: number, pitch = initialPitch): FieldLook {
  const forward = thirdPersonDirection(0, 1, yaw);
  return {
    yaw,
    camera(position, height, feet, blocked) {
      const pivot = { ...position, y: feet + height + 0.38 };
      const eyeAt = (distance: number) => ({
        x: pivot.x - forward.x * Math.cos(pitch) * distance,
        y: pivot.y - Math.sin(pitch) * distance,
        z: pivot.z - forward.z * Math.cos(pitch) * distance,
      });
      let distance = 5.6;
      const obstructed = (d: number) => {
        const eye = eyeAt(d);
        return eye.y < feet + 0.25 || blocked?.(pivot, eye);
      };
      if (obstructed(distance)) {
        let clear = 0;
        for (let i = 0; i < 8; ++i) {
          const mid = (clear + distance) / 2;
          if (obstructed(mid)) distance = mid;
          else clear = mid;
        }
        distance = clear;
      }
      return {
        eye: eyeAt(distance),
        look: {
          x: pivot.x + forward.x * Math.cos(pitch) * 8,
          y: pivot.y + Math.sin(pitch) * 8,
          z: pivot.z + forward.z * Math.cos(pitch) * 8,
        },
      };
    },
  };
}
