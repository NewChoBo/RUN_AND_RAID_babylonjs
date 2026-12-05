import {
  defaultTerrainLimits,
  type TerrainHazard,
  type TerrainPoint,
  type TerrainQuery,
  type TerrainShape,
  type TerrainSpec,
} from './terrain.ts';

type Surface = Exclude<TerrainShape, TerrainHazard>;

interface Cell {
  surface?: Surface;
  hazard?: TerrainHazard;
  edges: TerrainShape[];
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function contains(shape: TerrainShape, x: number, z: number) {
  return (
    x >= shape.x - shape.halfX &&
    x <= shape.x + shape.halfX &&
    z >= shape.z - shape.halfZ &&
    z <= shape.z + shape.halfZ
  );
}

export function buildTerrain(spec: TerrainSpec, limits = defaultTerrainLimits): TerrainQuery {
  const { sizeX, sizeZ, cell, base } = spec;
  if (![sizeX, sizeZ, cell].every((value) => Number.isFinite(value) && value > 0)) {
    throw new RangeError('Terrain extents and cell size must be positive and finite');
  }
  const minX = -sizeX / 2,
    maxX = sizeX / 2,
    minZ = -sizeZ / 2,
    maxZ = sizeZ / 2;
  const columns = Math.ceil(sizeX / cell),
    rows = Math.ceil(sizeZ / cell);
  const column = (x: number) => clamp(Math.floor((x - minX) / cell), 0, columns - 1);
  const row = (z: number) => clamp(Math.floor((z - minZ) / cell), 0, rows - 1);
  const cells: Cell[] = Array.from({ length: columns * rows }, () => ({ edges: [] }));
  const at = (i: number, j: number) => cells[j * columns + i]!;
  const inside = (x: number, z: number) => x >= minX && x <= maxX && z >= minZ && z <= maxZ;

  for (const shape of spec.shapes) {
    for (let j = row(shape.z - shape.halfZ); j <= row(shape.z + shape.halfZ); j++) {
      for (let i = column(shape.x - shape.halfX); i <= column(shape.x + shape.halfX); i++) {
        const tile = at(i, j);
        const x = minX + i * cell,
          z = minZ + j * cell;
        if (
          contains(shape, x, z) &&
          contains(shape, Math.min(maxX, x + cell), Math.min(maxZ, z + cell))
        ) {
          // A full layer replaces older edges of its own kind throughout this cell.
          const hazard = shape.kind === 'hazard';
          tile.edges = tile.edges.filter((edge) => (edge.kind === 'hazard') !== hazard);
          if (shape.kind === 'hazard') tile.hazard = shape;
          else tile.surface = shape;
        } else {
          tile.edges.push(shape);
        }
      }
    }
  }

  function surfaceAt(x: number, z: number) {
    x = clamp(x, minX, maxX);
    z = clamp(z, minZ, maxZ);
    const tile = at(column(x), row(z));
    for (let i = tile.edges.length - 1; i >= 0; i--) {
      const shape = tile.edges[i]!;
      if (shape.kind !== 'hazard' && contains(shape, x, z)) return shape;
    }
    return tile.surface;
  }

  function height(surface: Surface | undefined, x: number, z: number) {
    if (!surface) return base;
    if (surface.kind !== 'ramp') return surface.top;
    const alongX = surface.axis === 'x';
    const half = alongX ? surface.halfX : surface.halfZ;
    const offset = alongX ? clamp(x, minX, maxX) - surface.x : clamp(z, minZ, maxZ) - surface.z;
    const t = half > 0 ? clamp((offset + half) / (2 * half), 0, 1) : 0;
    return surface.from + (surface.to - surface.from) * t;
  }
  const groundAt = (x: number, z: number) => height(surfaceAt(x, z), x, z);

  // Split a half-cell stride at exact shape edges too, including walls thinner than one cell.
  function crossings(x: number, z: number, dx: number, dz: number) {
    const cuts = new Set<number>([0, 1]);
    function cut(edge: number, start: number, delta: number) {
      const t = (edge - start) / delta;
      if (t > 0 && t < 1) cuts.add(t);
    }
    cut(minX, x, dx);
    cut(maxX, x, dx);
    cut(minZ, z, dz);
    cut(maxZ, z, dz);
    for (let j = row(Math.min(z, z + dz)); j <= row(Math.max(z, z + dz)); j++) {
      for (let i = column(Math.min(x, x + dx)); i <= column(Math.max(x, x + dx)); i++) {
        const tile = at(i, j);
        cut(minX + i * cell, x, dx);
        cut(minZ + j * cell, z, dz);
        for (const edge of tile.edges) {
          if (edge.kind === 'hazard') continue;
          cut(edge.x - edge.halfX, x, dx);
          cut(edge.x + edge.halfX, x, dx);
          cut(edge.z - edge.halfZ, z, dz);
          cut(edge.z + edge.halfZ, z, dz);
        }
      }
    }
    return [...cuts].sort((a, b) => a - b);
  }

  const strides = (dx: number, dz: number) =>
    Math.max(1, Math.ceil(Math.hypot(dx, dz) / (cell / 2)));
  return {
    id: spec.id,
    shapes: spec.shapes,
    limits,
    bounds: { minX, maxX, minZ, maxZ },
    groundAt,
    standable(x, z, feet) {
      const surface = surfaceAt(x, z);
      return (
        inside(x, z) && surface?.kind !== 'wall' && height(surface, x, z) - feet <= limits.step
      );
    },
    hazardAt(x, z) {
      if (!inside(x, z)) return undefined;
      const tile = at(column(x), row(z));
      for (let i = tile.edges.length - 1; i >= 0; i--) {
        const shape = tile.edges[i]!;
        if (shape.kind === 'hazard' && contains(shape, x, z)) return shape.effect;
      }
      return tile.hazard?.effect;
    },
    move(from, dx, dz, feet, radius = 0) {
      let x = from.x,
        z = from.z;
      if (!spec.shapes.length)
        return {
          x: clamp(x + dx, minX + radius, maxX - radius),
          z: clamp(z + dz, minZ + radius, maxZ - radius),
        };
      const probes: TerrainPoint[] = [{ x: 0, z: 0 }];
      if (radius > 0) {
        const diagonal = radius * Math.SQRT1_2;
        for (const sign of [-1, 1]) {
          probes.push(
            { x: sign * radius, z: 0 },
            { x: 0, z: sign * radius },
            { x: sign * diagonal, z: diagonal },
            { x: sign * diagonal, z: -diagonal },
          );
        }
      }
      function travel(sx: number, sz: number) {
        let fraction = 1;
        // Leave clearance at a closed face when adding a rim offset rounds the contact inward.
        const clearance = 1e-9 / Math.hypot(sx, sz);
        for (const probe of probes) {
          const px = x + probe.x,
            pz = z + probe.z;
          // Each rim point starts on the floor it reached on the previous stride.
          let support = probe.x || probe.z ? Math.max(feet, groundAt(px, pz)) : feet;
          // A point already in a wall or past the edge, or under a ledge it could not have
          // climbed, does not hold the body there: the others decide whether it may move.
          const here = surfaceAt(px, pz);
          if (
            !inside(px, pz) ||
            here?.kind === 'wall' ||
            height(here, px, pz) - support > limits.step
          )
            continue;
          const cuts = crossings(px, pz, sx, sz);
          for (let i = 1; i < cuts.length; i++) {
            const start = cuts[i - 1]!,
              end = cuts[i]!,
              mid = (start + end) / 2;
            const mx = px + sx * mid,
              mz = pz + sz * mid;
            const surface = surfaceAt(mx, mz);
            if (!inside(mx, mz)) {
              fraction = Math.min(fraction, start);
              break;
            }
            if (
              surface?.kind === 'wall' ||
              height(surface, px + sx * start, pz + sz * start) - support > limits.step
            ) {
              fraction = Math.min(fraction, Math.max(0, start - clearance));
              break;
            }
            // Walk the continuous slope before testing the next discrete ledge.
            const ex = px + sx * end,
              ez = pz + sz * end;
            support = Math.max(feet, height(surface, ex, ez));
            const edge = surfaceAt(ex, ez);
            if (edge?.kind === 'wall' || height(edge, ex, ez) - support > limits.step) {
              fraction = Math.min(fraction, Math.max(0, end - clearance));
              break;
            }
          }
        }
        return fraction;
      }
      const count = strides(dx, dz);
      const sx = dx / count;
      const sz = dz / count;
      for (let i = 0; i < count; i++) {
        const fraction = travel(sx, sz);
        x += sx * fraction;
        z += sz * fraction;
        if (fraction < 1) {
          if (sx) {
            const rest = sx * (1 - fraction);
            x += rest * travel(rest, 0);
          }
          if (sz) {
            const rest = sz * (1 - fraction);
            z += rest * travel(0, rest);
          }
        }
        feet = Math.max(feet, groundAt(x, z));
      }
      return { x, z };
    },
    rayBlocked(a, b) {
      const dx = b.x - a.x,
        dz = b.z - a.z,
        dy = b.y - a.y;
      const count = strides(dx, dz);
      for (let i = 0; i < count; i++) {
        const x = a.x + dx * (i / count),
          z = a.z + dz * (i / count);
        const cuts = crossings(x, z, dx / count, dz / count);
        for (let j = 1; j < cuts.length; j++) {
          const start = (i + cuts[j - 1]!) / count,
            end = (i + cuts[j]!) / count,
            mid = (start + end) / 2;
          const surface = surfaceAt(a.x + dx * mid, a.z + dz * mid);
          // Ray and surface heights are linear between these two edges.
          for (const t of [start, end]) {
            const px = a.x + dx * t,
              pz = a.z + dz * t;
            if (Math.max(height(surface, px, pz), groundAt(px, pz)) > a.y + dy * t) return true;
          }
        }
      }
      return false;
    },
  };
}
