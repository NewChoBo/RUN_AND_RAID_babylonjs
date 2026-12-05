import {
  defaultTerrainLimits,
  hillHeight,
  placedCollider,
  type TerrainHazard,
  type TerrainHill,
  type TerrainPoint,
  type TerrainQuery,
  type TerrainShape,
  type TerrainSpec,
} from './terrain.ts';

type Surface = Exclude<TerrainShape, TerrainHazard | TerrainHill>;

interface Cell {
  surface?: Surface;
  hazard?: TerrainHazard;
  edges: (Surface | TerrainHazard)[];
  hills?: TerrainHill[];
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

// In ellipse coordinates the nearest point on the segment is also its highest ground.
// For an inclined line, subdivide only where the crest could reach above the lower end.
function hillAboveLine(
  hill: TerrainHill,
  x: number,
  z: number,
  dx: number,
  dz: number,
  y: number,
  dy: number,
) {
  if (hill.top <= Math.min(y, y + dy)) return false;
  const ux = (x - hill.x) / hill.halfX,
    uz = (z - hill.z) / hill.halfZ;
  const vx = dx / hill.halfX,
    vz = dz / hill.halfZ;
  const speed2 = vx * vx + vz * vz;
  const crest = speed2 ? -(ux * vx + uz * vz) / speed2 : 0;
  const heightAt = (t: number) => {
    const d = Math.hypot(ux + vx * t, uz + vz * t);
    return d < 1 ? (hill.top * (1 + Math.cos(Math.PI * d))) / 2 : 0;
  };
  // The rise per unit t is bounded by the steepest radial slope times the normalized speed.
  if (dy >= ((hill.top * Math.PI) / 2) * Math.sqrt(speed2)) return heightAt(0) > y + 1e-9;
  // The cosine profile's radial and tangential curvatures are both bounded by top * π² / 2.
  // This bounds the height above a chord and keeps near-tangent rays cheap to resolve.
  const chordError = (hill.top * Math.PI ** 2 * speed2) / 16;
  function above(lo: number, hi: number): boolean {
    const t = clamp(crest, lo, hi);
    const peak = heightAt(t);
    if (peak > y + dy * t + 1e-9) return true;
    const lower = dy >= 0 ? lo : hi;
    if (peak <= y + dy * lower + 1e-9) return false;
    const endpointGap = Math.max(heightAt(lo) - (y + dy * lo), heightAt(hi) - (y + dy * hi));
    if (endpointGap > 1e-9) return true;
    if (endpointGap + chordError * (hi - lo) ** 2 <= 1e-9) return false;
    const mid = (lo + hi) / 2;
    if (mid === lo || mid === hi) return false;
    return above(lo, mid) || above(mid, hi);
  }
  return above(0, 1);
}

function contains(shape: TerrainShape, x: number, z: number) {
  return (
    x >= shape.x - shape.halfX &&
    x <= shape.x + shape.halfX &&
    z >= shape.z - shape.halfZ &&
    z <= shape.z + shape.halfZ
  );
}

/**
 * Bake a map. Placed objects stand on the ground its shapes lay, each on the height under its
 * centre (open ground outside the map), and their boxes are laid over the shapes.
 */
export function buildTerrain(spec: TerrainSpec, limits = defaultTerrainLimits): TerrainQuery {
  const placements = spec.placements ?? [];
  if (!placements.length) return bakeTerrain(spec, limits);
  const bare = bakeTerrain({ ...spec, placements: [] }, limits);
  const { minX, maxX, minZ, maxZ } = bare.bounds;
  const placed = placements.map(
    ({ x, z, y }) =>
      y ?? (x >= minX && x <= maxX && z >= minZ && z <= maxZ ? bare.groundAt(x, z) : spec.base),
  );
  // Boxes wholly outside the map stop nothing: nothing stands there.
  const boxes = placements.flatMap((placement, index) =>
    placement.colliders
      .map((collider) => placedCollider(placement, collider, placed[index]!))
      .filter(
        (box) =>
          box.x + box.halfX > minX &&
          box.x - box.halfX < maxX &&
          box.z + box.halfZ > minZ &&
          box.z - box.halfZ < maxZ,
      ),
  );
  return { ...bakeTerrain({ ...spec, shapes: [...spec.shapes, ...boxes] }, limits), placed };
}

function bakeTerrain(spec: TerrainSpec, limits: typeof defaultTerrainLimits): TerrainQuery {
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
  const hasHills = spec.shapes.some((shape) => shape.kind === 'hill');
  // On a map with hills, most slope cells are gentle enough in every direction. A move
  // wholly on such ground reaches its end without splitting the path for each rim probe.
  const probeCells = hasHills ? new Uint8Array(cells.length) : undefined;

  for (const shape of spec.shapes) {
    const needsProbe =
      shape.kind === 'hill'
        ? ((shape.top * Math.PI) / (2 * Math.min(shape.halfX, shape.halfZ))) * (cell / 2) >
          limits.step
        : shape.kind !== 'hazard';
    for (let j = row(shape.z - shape.halfZ); j <= row(shape.z + shape.halfZ); j++) {
      for (let i = column(shape.x - shape.halfX); i <= column(shape.x + shape.halfX); i++) {
        const tile = at(i, j);
        if (needsProbe && probeCells) probeCells[j * columns + i] = 1;
        if (shape.kind === 'hill') {
          (tile.hills ??= []).push(shape);
          continue;
        }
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
    if (!surface) {
      if (!hasHills) return base;
      x = clamp(x, minX, maxX);
      z = clamp(z, minZ, maxZ);
      const hills = at(column(x), row(z)).hills;
      return hills ? base + hillHeight(hills, x, z) : base;
    }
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
      if (probeCells) {
        const left = Math.min(x, x + dx) - radius,
          right = Math.max(x, x + dx) + radius;
        const low = Math.min(z, z + dz) - radius,
          high = Math.max(z, z + dz) + radius;
        if (inside(left, low) && inside(right, high)) {
          let clear = true;
          const first = column(left),
            after = column(right) + 1;
          for (let j = row(low); clear && j <= row(high); j++) {
            for (let i = first; i < after; i++) {
              if (probeCells[j * columns + i]) {
                clear = false;
                break;
              }
            }
          }
          if (clear) return { x: x + dx, z: z + dz };
        }
      }
      // An airborne body may clear a hill. A body walking down one cannot carry its old
      // summit height across a valley to clear another hill later in this move.
      const airborneFeet = hasHills && feet > groundAt(x, z) ? feet : -Infinity;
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
            if (hasHills && !surface) {
              const hills = at(column(mx), row(mz)).hills;
              const ax = px + sx * start,
                az = pz + sz * start;
              // Scale the half-cell walking allowance for short ticks and split strides.
              const rise = (limits.step * Math.hypot(ex - ax, ez - az)) / (cell / 2);
              const foot = Math.max(airborneFeet, groundAt(ax, az));
              if (
                hills?.some((h) => hillAboveLine(h, ax, az, ex - ax, ez - az, foot - base, rise))
              ) {
                fraction = Math.min(fraction, start);
                break;
              }
            }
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
          // Floors and ramps are linear here. Check curved ground between the endpoints too.
          if (hasHills && !surface) {
            const hills = at(column(a.x + dx * mid), row(a.z + dz * mid)).hills;
            const x0 = clamp(a.x + dx * start, minX, maxX);
            const z0 = clamp(a.z + dz * start, minZ, maxZ);
            const sx = clamp(a.x + dx * end, minX, maxX) - x0;
            const sz = clamp(a.z + dz * end, minZ, maxZ) - z0;
            if (
              hills?.some((h) =>
                hillAboveLine(h, x0, z0, sx, sz, a.y + dy * start - base, dy * (end - start)),
              )
            )
              return true;
          }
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
