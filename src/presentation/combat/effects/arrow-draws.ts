import type { ShapeDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';

/** An arrow's head and shaft, in metres: the point is at the arrow's position. */
const head = { length: 0.18, width: 0.15 } as const;
const shaft = { length: 0.74, width: 0.044, behind: 0.49 } as const;

/**
 * An arrow flying or stuck along `direction`, with its point at `tip`: a four-sided head and a
 * thin shaft behind it, lit by its own colour.
 */
export function arrowDraws(
  tip: Vec3,
  direction: Vec3,
  color: string,
  opacity: number,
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
      center: back(head.length / 2),
      size: { x: head.width, y: head.length, z: head.width },
      ...turn,
      surface: 'flat',
      ink,
    },
    {
      kind: 'shape',
      shape: 'cylinder',
      center: back(shaft.behind),
      size: { x: shaft.width, y: shaft.length, z: shaft.width },
      ...turn,
      surface: 'flat',
      ink,
    },
  ];
}
