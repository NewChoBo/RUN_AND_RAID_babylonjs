import type { TerrainPoint, TerrainQuery, TerrainShape } from './terrain.ts';

/** Picks a point near `point` where a body fits, or none; `random` orders the search. */
export type PlacePoint = (
  point: TerrainPoint,
  random: { next(): number },
) => TerrainPoint | undefined;

/** Sample each rectangle face and each open interval where the effective terrain is constant. */
function slices(shapes: readonly TerrainShape[], center: number, radius: number, axis: 'x' | 'z') {
  const low = center - radius,
    high = center + radius;
  const cuts = new Set([low, high]);
  for (const shape of shapes) {
    const half = axis === 'x' ? shape.halfX : shape.halfZ;
    for (const edge of [shape[axis] - half, shape[axis] + half])
      if (edge > low && edge < high) cuts.add(edge);
  }
  const sorted = [...cuts].sort((a, b) => a - b);
  return sorted.flatMap((edge, i) => {
    const face = { at: edge, distance: Math.abs(edge - center) };
    if (!i) return [face];
    const prev = sorted[i - 1]!;
    return [face, { at: (prev + edge) / 2, distance: Math.max(0, prev - center, center - edge) }];
  });
}

const sides = [
  { x: -1, z: -1, dx: 1, dz: 0 },
  { x: 1, z: -1, dx: 0, dz: 1 },
  { x: 1, z: 1, dx: -1, dz: 0 },
  { x: -1, z: 1, dx: 0, dz: -1 },
];

/**
 * Where a body of `radius` can be put on `map`: inside its bounds, off walls and pits. Tries the
 * point brought inside the bounds first, then rings of nearby grid points in seeded order.
 */
export function placementNear(map: TerrainQuery, radius: number): PlacePoint {
  const minX = map.bounds.minX + radius,
    maxX = map.bounds.maxX - radius;
  const minZ = map.bounds.minZ + radius,
    maxZ = map.bounds.maxZ - radius;
  const clear = (x: number, z: number) =>
    map.standable(x, z, map.supportAt(x, z, -Infinity)) && map.hazardAt(x, z) !== 'pit';
  function fits(x: number, z: number) {
    if (!clear(x, z) || map.boxesClear?.(x, z, map.supportAt(x, z, -Infinity), radius) === false)
      return false;
    if (map.shapes) {
      const nearby = map.shapes.filter(
        (shape) =>
          Math.abs(shape.x - x) <= shape.halfX + radius &&
          Math.abs(shape.z - z) <= shape.halfZ + radius,
      );
      if (
        !nearby.some(
          (shape) => shape.kind === 'wall' || (shape.kind === 'hazard' && shape.effect === 'pit'),
        )
      )
        return true;
      // Check the effective surface in each part of the disc, including partial overlays.
      const columns = slices(nearby, x, radius, 'x'),
        rows = slices(nearby, z, radius, 'z');
      return columns.every((col) =>
        rows.every(
          (row) => col.distance ** 2 + row.distance ** 2 > radius * radius || clear(col.at, row.at),
        ),
      );
    }
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4;
      if (!clear(x + radius * Math.cos(angle), z + radius * Math.sin(angle))) return false;
    }
    return true;
  }
  return (point, random) => {
    if (minX > maxX || minZ > maxZ) return;
    const x = Math.max(minX, Math.min(maxX, point.x)),
      z = Math.max(minZ, Math.min(maxZ, point.z));
    if (fits(x, z)) return { x, z };
    const spacing = 0.5;
    const rings = Math.ceil(Math.max(maxX - minX, maxZ - minZ) / spacing);
    for (let r = 1; r <= rings; r++) {
      const start = Math.floor(random.next() * 4);
      for (let face = 0; face < 4; face++) {
        const side = sides[(start + face) % 4]!;
        for (let offset = 0; offset < 2 * r; offset++) {
          const px = x + (side.x * r + side.dx * offset) * spacing;
          const pz = z + (side.z * r + side.dz * offset) * spacing;
          if (px >= minX && px <= maxX && pz >= minZ && pz <= maxZ && fits(px, pz))
            return { x: px, z: pz };
        }
      }
    }
  };
}
