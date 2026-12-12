import { diskEntry, diskTouches, hitsBox } from './box-collision.ts';
import {
  bodyHeight,
  type PlacedBox,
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
  boxes?: PlacedBox[];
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

/** Part of a map to bake, by its edges in metres. */
export interface TerrainWindow {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** The highest open, platform, ramp or hill ground of the shapes at a point, without a grid. */
function shapesFloor(shapes: readonly TerrainShape[], base: number, x: number, z: number) {
  for (let i = shapes.length - 1; i >= 0; i--) {
    const shape = shapes[i]!;
    if (shape.kind === 'hazard' || shape.kind === 'hill' || !contains(shape, x, z)) continue;
    if (shape.kind !== 'ramp') return shape.top;
    const alongX = shape.axis === 'x';
    const half = alongX ? shape.halfX : shape.halfZ;
    const offset = alongX ? x - shape.x : z - shape.z;
    const t = half > 0 ? clamp((offset + half) / (2 * half), 0, 1) : 0;
    return shape.from + (shape.to - shape.from) * t;
  }
  return base + hillHeight(shapes, x, z);
}

/**
 * Bake a map. Placed objects stand on the ground its shapes lay, each on the height under its
 * centre (open ground outside the map), and their boxes are laid over the shapes.
 *
 * `window` bakes only that part of the map, widened to whole cells of the map's grid: the grid,
 * the bounds bodies keep to and every answer cover the window alone, so a streamed world bakes the
 * sectors around play instead of the whole map. Inside it the answers are the whole map's.
 */
export function buildTerrain(
  spec: TerrainSpec,
  limits = defaultTerrainLimits,
  breakable?: ReadonlySet<number>,
  window?: TerrainWindow,
): TerrainQuery {
  const { sizeX, sizeZ, cell, base } = spec;
  if (![sizeX, sizeZ, cell].every((value) => Number.isFinite(value) && value > 0)) {
    throw new RangeError('Terrain extents and cell size must be positive and finite');
  }
  const mapMinX = -sizeX / 2,
    mapMaxX = sizeX / 2,
    mapMinZ = -sizeZ / 2,
    mapMaxZ = sizeZ / 2;
  const snapLow = (edge: number, low: number) =>
    window ? Math.max(low, low + Math.floor((edge - low) / cell) * cell) : low;
  const snapHigh = (edge: number, low: number, high: number) =>
    window ? Math.min(high, low + Math.ceil((edge - low) / cell) * cell) : high;
  const minX = snapLow(window?.minX ?? mapMinX, mapMinX),
    maxX = snapHigh(window?.maxX ?? mapMaxX, mapMinX, mapMaxX),
    minZ = snapLow(window?.minZ ?? mapMinZ, mapMinZ),
    maxZ = snapHigh(window?.maxZ ?? mapMaxZ, mapMinZ, mapMaxZ);
  if (!(maxX > minX && maxZ > minZ)) throw new RangeError('The window misses the map');
  const columns = Math.ceil((maxX - minX) / cell),
    rows = Math.ceil((maxZ - minZ) / cell);
  const column = (x: number) => clamp(Math.floor((x - minX) / cell), 0, columns - 1);
  const row = (z: number) => clamp(Math.floor((z - minZ) / cell), 0, rows - 1);
  const cells: Cell[] = Array.from({ length: columns * rows }, () => ({ edges: [] }));
  const at = (i: number, j: number) => cells[j * columns + i]!;
  const inside = (x: number, z: number) => x >= minX && x <= maxX && z >= minZ && z <= maxZ;
  const hasHills = spec.shapes.some((shape) => shape.kind === 'hill');
  // Bit 1 requests terrain rim probes and bit 2 a swept disc against placed boxes.
  // Empty cells and gentle hills need neither check away from the map edge.
  const probeCells = hasHills || spec.placements?.length ? new Uint8Array(cells.length) : undefined;

  for (const shape of spec.shapes) {
    // A window leaves out what lies wholly beyond it.
    if (
      window &&
      (shape.x + shape.halfX < minX ||
        shape.x - shape.halfX > maxX ||
        shape.z + shape.halfZ < minZ ||
        shape.z - shape.halfZ > maxZ)
    )
      continue;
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

  function surfaceAt(pointX: number, pointZ: number) {
    const x = clamp(pointX, minX, maxX);
    const z = clamp(pointZ, minZ, maxZ);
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
      const hx = clamp(x, minX, maxX);
      const hz = clamp(z, minZ, maxZ);
      const hills = at(column(hx), row(hz)).hills;
      return hills ? base + hillHeight(hills, hx, hz) : base;
    }
    if (surface.kind !== 'ramp') return surface.top;
    const alongX = surface.axis === 'x';
    const half = alongX ? surface.halfX : surface.halfZ;
    const offset = alongX ? clamp(x, minX, maxX) - surface.x : clamp(z, minZ, maxZ) - surface.z;
    const t = half > 0 ? clamp((offset + half) / (2 * half), 0, 1) : 0;
    return surface.from + (surface.to - surface.from) * t;
  }
  const bareAt = (x: number, z: number) => height(surfaceAt(x, z), x, z);
  const boxes: PlacedBox[] = [];
  const breakableBoxes = new Map<number, Set<PlacedBox>>();
  const placed = spec.placements?.map((placement, index) => {
    const owned = breakable?.has(index) ? new Set<PlacedBox>() : undefined;
    if (owned) breakableBoxes.set(index, owned);
    const { x, z } = placement;
    // A placement standing on the map beyond the window still stands on the map's ground there.
    const onMap = x >= mapMinX && x <= mapMaxX && z >= mapMinZ && z <= mapMaxZ;
    const baseY =
      placement.y ??
      (inside(x, z) ? bareAt(x, z) : onMap ? shapesFloor(spec.shapes, base, x, z) : base);
    for (const collider of placement.colliders) {
      const box = placedCollider(placement, collider, baseY);
      if (
        box.x + box.halfX <= minX ||
        box.x - box.halfX >= maxX ||
        box.z + box.halfZ <= minZ ||
        box.z - box.halfZ >= maxZ
      )
        continue;
      boxes.push(box);
      owned?.add(box);
      for (let j = row(box.z - box.halfZ); j <= row(box.z + box.halfZ); j++)
        for (let i = column(box.x - box.halfX); i <= column(box.x + box.halfX); i++) {
          (at(i, j).boxes ??= []).push(box);
          probeCells![j * columns + i]! |= 2;
        }
    }
    return baseY;
  });
  const boxesAt = (x: number, z: number) => at(column(x), row(z)).boxes;
  function supportAt(x: number, z: number, feet: number) {
    let floor = bareAt(x, z);
    const nearby = boxesAt(x, z);
    if (nearby)
      for (const box of nearby)
        if (box.kind === 'platform' && box.top <= feet + limits.step && contains(box, x, z))
          floor = Math.max(floor, box.top);
    return floor;
  }
  function groundAt(x: number, z: number) {
    let highest = bareAt(x, z);
    const nearby = boxesAt(x, z);
    if (nearby)
      for (const box of nearby) if (contains(box, x, z)) highest = Math.max(highest, box.top);
    return highest;
  }
  function nearbyBoxes(left: number, right: number, low: number, high: number) {
    const nearby = new Set<PlacedBox>();
    for (let j = row(low); j <= row(high); j++)
      for (let i = column(left); i <= column(right); i++) {
        const list = at(i, j).boxes;
        if (list) for (const box of list) nearby.add(box);
      }
    return nearby;
  }
  function boxesClear(x: number, z: number, feet: number, radius: number, body = bodyHeight) {
    for (const box of nearbyBoxes(x - radius, x + radius, z - radius, z + radius))
      if (
        box.top > feet + limits.step &&
        box.bottom < feet + body &&
        diskTouches(x, z, radius, box)
      )
        return false;
    return true;
  }
  function verticalContact(x: number, z: number, from: number, to: number, radius: number) {
    if (from === to) return;
    if (from > to) {
      // Land on the highest platform crossed by the centre of the feet.
      let floor = -Infinity;
      for (const box of boxesAt(x, z) ?? [])
        if (box.kind === 'platform' && box.top <= from && box.top >= to && contains(box, x, z))
          floor = Math.max(floor, box.top);
      return floor === -Infinity ? undefined : floor;
    }
    let ceiling = Infinity;
    for (const box of nearbyBoxes(x - radius, x + radius, z - radius, z + radius)) {
      const limit = box.bottom - bodyHeight;
      if (limit >= from && limit <= to && diskTouches(x, z, radius, box))
        ceiling = Math.min(ceiling, limit);
    }
    return ceiling === Infinity ? undefined : ceiling;
  }

  const endpoints: readonly number[] = [0, 1];
  // Split a half-cell stride at exact shape edges too, including walls thinner than one cell.
  function crossings(x: number, z: number, dx: number, dz: number) {
    let cuts: Set<number> | undefined;
    function cut(edge: number, start: number, delta: number) {
      const t = (edge - start) / delta;
      if (t > 0 && t < 1) (cuts ??= new Set(endpoints)).add(t);
    }
    cut(minX, x, dx);
    cut(maxX, x, dx);
    cut(minZ, z, dz);
    cut(maxZ, z, dz);
    const firstRow = row(Math.min(z, z + dz)),
      lastRow = row(Math.max(z, z + dz));
    const firstCol = column(Math.min(x, x + dx)),
      lastCol = column(Math.max(x, x + dx));
    for (let j = firstRow; j <= lastRow; j++) {
      for (let i = firstCol; i <= lastCol; i++) {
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
    return cuts ? [...cuts].sort((a, b) => a - b) : endpoints;
  }

  const strides = (dx: number, dz: number) =>
    Math.max(1, Math.ceil(Math.hypot(dx, dz) / (cell / 2)));

  // A half-cell stride touches at most two rows and columns. On one uninterrupted
  // floor no rim point crosses a wall, step or hill along that stride.
  function sameFloor(x: number, z: number, endX: number, endZ: number) {
    if (!inside(endX, endZ)) return false;
    const left = column(Math.min(x, endX)),
      right = column(Math.max(x, endX));
    const bottom = row(Math.min(z, endZ)),
      top = row(Math.max(z, endZ));
    const surface = at(left, bottom).surface;
    for (let j = bottom; j <= top; j++)
      for (let i = left; i <= right; i++) {
        const tile = at(i, j);
        if (tile.surface !== surface || tile.edges.length || tile.hills) return false;
      }
    return true;
  }

  let shapes: readonly TerrainShape[] = boxes.length ? [...spec.shapes, ...boxes] : spec.shapes;
  return {
    id: spec.id,
    get shapes() {
      return shapes;
    },
    ...(breakableBoxes.size && {
      removePlacement(index: number) {
        const owned = breakableBoxes.get(index);
        if (!owned) return;
        breakableBoxes.delete(index);
        for (const tile of cells)
          if (tile.boxes) tile.boxes = tile.boxes.filter((box) => !owned.has(box));
        shapes = shapes.filter((shape) => !owned.has(shape as PlacedBox));
      },
    }),
    placed,
    ...(boxes.length && { verticalContact, boxesClear }),
    limits,
    bounds: { minX, maxX, minZ, maxZ },
    groundAt: boxes.length ? groundAt : bareAt,
    supportAt: boxes.length ? supportAt : bareAt,
    standable(x, z, feet, body = bodyHeight) {
      const surface = surfaceAt(x, z);
      const nearby = boxes.length ? boxesAt(x, z) : undefined;
      const head = nearby ? Math.max(feet, supportAt(x, z, feet)) + body : feet + body;
      if (nearby)
        for (const box of nearby) {
          // Infinity is the legacy top-down placement probe: walls have no standing surface.
          if (
            contains(box, x, z) &&
            (feet === Infinity
              ? box.kind === 'wall'
              : box.top > feet + limits.step && box.bottom < head)
          )
            return false;
        }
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
    move(from, dx, dz, startFeet, radius = 0, body = bodyHeight) {
      let x = from.x,
        z = from.z,
        feet = startFeet;
      if (!spec.shapes.length && !boxes.length)
        return {
          x: clamp(x + dx, minX + radius, maxX - radius),
          z: clamp(z + dz, minZ + radius, maxZ - radius),
        };
      if (dx === 0 && dz === 0) return { x, z };
      let checkShapes = true;
      let checkBoxes = boxes.length > 0;
      if (probeCells) {
        const left = Math.min(x, x + dx) - radius,
          right = Math.max(x, x + dx) + radius;
        const low = Math.min(z, z + dz) - radius,
          high = Math.max(z, z + dz) + radius;
        if (inside(left, low) && inside(right, high)) {
          let mask = 0;
          const first = column(left),
            after = column(right) + 1;
          for (let j = row(low); mask !== 3 && j <= row(high); j++) {
            for (let i = first; i < after; i++) {
              mask |= probeCells[j * columns + i]!;
            }
          }
          checkShapes = !!(mask & 1);
          checkBoxes = !!(mask & 2);
          if (!mask) return { x: x + dx, z: z + dz };
        }
      }
      // An airborne body may clear a hill. A body walking down one cannot carry its old
      // summit height across a valley to clear another hill later in this move.
      const airborneFeet = hasHills && feet > supportAt(x, z, feet) ? feet : -Infinity;
      const probes: TerrainPoint[] = checkShapes ? [{ x: 0, z: 0 }] : [];
      if (checkShapes && radius > 0) {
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
        if (checkBoxes) {
          const nearby = nearbyBoxes(
            Math.min(x, x + sx) - radius,
            Math.max(x, x + sx) + radius,
            Math.min(z, z + sz) - radius,
            Math.max(z, z + sz) + radius,
          );
          for (const box of nearby) {
            if (box.kind === 'platform' && box.top > feet && box.top <= feet + limits.step) {
              // Stepping up also raises the head. Test the new clearance as the centre mounts the step.
              const t = diskEntry(x, z, sx, sz, 0, box);
              if (t <= 1 && !boxesClear(x + sx * t, z + sz * t, box.top, radius, body))
                fraction = Math.min(fraction, Math.max(0, t - clearance));
            }
            if (box.top <= feet + limits.step || box.bottom >= feet + body) continue;
            fraction = Math.min(
              fraction,
              Math.max(0, diskEntry(x, z, sx, sz, radius, box) - clearance),
            );
          }
        }
        for (const probe of probes) {
          const px = x + probe.x,
            pz = z + probe.z;
          // A point already in a wall or past the edge, or under a ledge it could not have
          // climbed, does not hold the body there: the others decide whether it may move.
          if (!inside(px, pz)) continue;
          if (sameFloor(px, pz, px + sx, pz + sz)) continue;
          const here = surfaceAt(px, pz);
          if (here?.kind === 'wall') continue;
          const ground = height(here, px, pz);
          // Each rim point starts on the floor it reached on the previous stride.
          let support = probe.x || probe.z ? Math.max(feet, ground) : feet;
          if (ground - support > limits.step) continue;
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
              const foot = Math.max(airborneFeet, supportAt(ax, az, feet));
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
        if (fraction < 1 && (!checkBoxes || (sx !== 0 && sz !== 0))) {
          if (sx) {
            const rest = sx * (1 - fraction);
            x += rest * travel(rest, 0);
          }
          if (sz) {
            const rest = sz * (1 - fraction);
            z += rest * travel(0, rest);
          }
        }
        feet = Math.max(feet, supportAt(x, z, feet));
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
        if (boxes.length) {
          const end = (i + 1) / count;
          const ex = a.x + dx * end,
            ez = a.z + dz * end;
          let openGround = true;
          for (let j = row(Math.min(z, ez)); j <= row(Math.max(z, ez)); j++)
            for (let k = column(Math.min(x, ex)); k <= column(Math.max(x, ex)); k++) {
              const tile = at(k, j);
              if (tile.surface || tile.edges.length || tile.hills) openGround = false;
              if (tile.boxes)
                for (const box of tile.boxes) if (hitsBox(a, dx, dy, dz, box)) return true;
            }
          // A stride over bare ground only meets the floor if its lower endpoint is below it.
          if (openGround) {
            if (a.y + dy * (dy < 0 ? end : i / count) < base) return true;
            continue;
          }
        }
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
            if (Math.max(height(surface, px, pz), bareAt(px, pz)) > a.y + dy * t) return true;
          }
        }
      }
      return false;
    },
  };
}
