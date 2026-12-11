import type { ShapeDraw, ShapeSurface } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';

/** An arrow's head and shaft, in metres: the point is at the arrow's position. */
const head = { length: 0.18, width: 0.15 } as const;
const shaft = { length: 0.74, width: 0.044, behind: 0.49 } as const;

/**
 * An arrow flying or stuck along `direction`, with its point at `tip`: a four-sided head and a
 * thin shaft behind it, lit by its own colour. `width` and `length` stretch it across and along its
 * flight; a `lit` arrow is shaded by the stage's lights instead of glowing.
 */
export function arrowDraws(
  tip: Vec3,
  direction: Vec3,
  color: string,
  opacity: number,
  {
    width = 1,
    length: stretch = 1,
    surface = 'flat',
  }: { width?: number; length?: number; surface?: ShapeSurface } = {},
): ShapeDraw[] {
  const length = Math.hypot(direction.x, direction.y, direction.z);
  if (!length || opacity <= 0) return [];
  const [x, y, z] = [direction.x / length, direction.y / length, direction.z / length];
  // Shapes turn their upward axis onto the direction: a cone's point leads.
  const turn = { yaw: Math.atan2(x, z), pitch: Math.acos(Math.max(-1, Math.min(1, y))) };
  const back = (distance: number): Vec3 => ({
    x: tip.x - x * distance,
    y: tip.y - y * distance,
    z: tip.z - z * distance,
  });
  const ink = { color, opacity };
  return [
    {
      kind: 'shape',
      shape: 'cone',
      center: back((head.length / 2) * stretch),
      size: {
        x: head.width * width,
        y: head.length * stretch,
        z: head.width * width,
      },
      ...turn,
      surface,
      ink,
    },
    {
      kind: 'shape',
      shape: 'cylinder',
      center: back(shaft.behind * stretch),
      size: {
        x: shaft.width * width,
        y: shaft.length * stretch,
        z: shaft.width * width,
      },
      ...turn,
      surface,
      ink,
    },
  ];
}
