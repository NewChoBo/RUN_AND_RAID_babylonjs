import type { PolylineDraw } from '../contract/frame.ts';
import type { Vec3 } from '../vec3.ts';

/** The mean of some points. */
export function centroid(points: readonly Vec3[]): Vec3 {
  let [x, y, z] = [0, 0, 0];
  for (const point of points) [x, y, z] = [x + point.x, y + point.y, z + point.z];
  return { x: x / points.length, y: y / points.length, z: z / points.length };
}

/**
 * The two edges of a polyline drawn as a ribbon `width` wide. The ribbon stands at the middle of
 * its points, so the transparent sort finds it there, and `edges` holds, for each point (a closed
 * line repeats its first), its left then its right edge as x, y, z from `middle`. A point spreads
 * along its `offsets` entry, or else sideways along the ground across its neighbours.
 */
export function ribbonEdges(
  { points, offsets, closed }: Pick<PolylineDraw, 'points' | 'offsets' | 'closed'>,
  width: number,
) {
  const count = points.length + (closed ? 1 : 0);
  const point = (index: number) => points[index % points.length]!;
  const neighbour = (index: number) =>
    closed
      ? point((index + points.length) % points.length)
      : point(Math.max(0, Math.min(points.length - 1, index)));
  const middle = centroid(points);
  const edges = new Float32Array(6 * count);
  for (let index = 0; index < count; index++) {
    const at = point(index);
    const [x, y, z] = [at.x - middle.x, at.y - middle.y, at.z - middle.z];
    const offset = offsets?.[index % points.length];
    let [ox, oy, oz] = [0, 0, 0];
    if (offset) [ox, oy, oz] = [offset.x, offset.y, offset.z];
    else {
      const before = neighbour(index - 1);
      const after = neighbour(index + 1);
      const dx = after.x - before.x;
      const dz = after.z - before.z;
      const reach = width / 2 / (Math.hypot(dx, dz) || 1);
      [ox, oz] = [dz * reach, -dx * reach];
    }
    edges.set([x + ox, y + oy, z + oz, x - ox, y - oy, z - oz], 6 * index);
  }
  return { count, middle, edges };
}
