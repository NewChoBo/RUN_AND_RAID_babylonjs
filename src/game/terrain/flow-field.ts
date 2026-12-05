import type { TerrainPoint, TerrainQuery } from './terrain.ts';

export interface FlowField {
  /** Returns true when the goal changed cells and the distances were rebuilt. */
  retarget(goal: TerrainPoint): boolean;
  distanceAt(x: number, z: number): number;
  directionAt(x: number, z: number, direct?: boolean): { dx: number; dz: number } | null;
}

const east = 0,
  west = 1,
  north = 2,
  south = 3;
const ix = [1, -1, 0, 0, 1, -1, 1, -1];
const iz = [0, 0, 1, -1, 1, 1, -1, -1];

/** Each queue receives relaxations of one fixed cost, in nondecreasing distance order. */
function workQueue(capacity: number) {
  return { ids: new Int32Array(capacity), costs: new Float64Array(capacity), head: 0, end: 0 };
}

export function createFlowField(
  map: TerrainQuery,
  { cell = 0.5, step = map.limits.step, drop = 3, radius = 0 } = {},
): FlowField {
  if (!Number.isFinite(cell) || cell <= 0 || !(step >= 0 && drop >= 0 && radius >= 0))
    throw new RangeError('Invalid flow field dimensions or movement limits');
  const minX = map.bounds.minX + radius,
    minZ = map.bounds.minZ + radius;
  const maxX = map.bounds.maxX - radius,
    maxZ = map.bounds.maxZ - radius;
  const width = Math.max(0, Math.ceil((maxX - minX) / cell)),
    depth = Math.max(0, Math.ceil((maxZ - minZ) / cell));
  const count = width * depth;
  function center(start: number, end: number, i: number) {
    const low = start + i * cell;
    return (low + Math.min(end, low + cell)) / 2;
  }
  const centerX = (id: number) => center(minX, maxX, id % width);
  const centerZ = (id: number) => center(minZ, maxZ, Math.floor(id / width));
  function index(x: number, z: number) {
    if (!(x >= minX && x <= maxX && z >= minZ && z <= maxZ)) return -1;
    return (
      Math.min(width - 1, Math.floor((x - minX) / cell)) +
      Math.min(depth - 1, Math.floor((z - minZ) / cell)) * width
    );
  }

  const offsets = ix.map((x, d) => x + iz[d]! * width);
  const floor = new Float64Array(count);
  const walkable = new Uint8Array(count);
  const edges = new Uint8Array(count);
  for (let id = 0; id < count; id++) {
    const x = centerX(id),
      z = centerZ(id);
    floor[id] = map.groundAt(x, z);
    if (!map.standable(x, z, Infinity) || map.hazardAt(x, z) === 'pit') continue;
    if (
      radius &&
      !ix.every((dx, d) => {
        const r = d < 4 ? radius : radius * Math.SQRT1_2;
        return map.standable(x + dx * r, z + iz[d]! * r, Infinity);
      })
    )
      continue;
    walkable[id] = 1;
  }
  // Bake directed edges once. Test the segment too: a wall can be thinner than a cell.
  for (let d = 0; d < 8; d++) {
    for (let id = 0; id < count; id++) {
      if (!walkable[id]) continue;
      const x = centerX(id),
        z = centerZ(id);
      const col = (id % width) + ix[d]!;
      const next = id + offsets[d]!;
      if (col < 0 || col >= width || !walkable[next]) continue;
      const dx = centerX(next) - x,
        dz = centerZ(next) - z;
      const rise = floor[next]! - floor[id]!;
      if (rise > step || rise < -drop) continue;
      if (d >= 4) {
        const h = dx > 0 ? east : west,
          v = dz > 0 ? north : south;
        if (
          !(edges[id]! & (1 << h)) ||
          !(edges[id]! & (1 << v)) ||
          !(edges[id + offsets[h]!]! & (1 << v)) ||
          !(edges[id + offsets[v]!]! & (1 << h))
        )
          continue;
      }
      const feet = floor[id]! + Math.max(0, step - map.limits.step);
      const end = map.move({ x, z }, dx, dz, feet, radius);
      if (Math.hypot(end.x - x - dx, end.z - z - dz) < 1e-10) edges[id]! |= 1 << d;
    }
  }

  const distances = new Float64Array(count).fill(Infinity);
  const nextCell = new Int32Array(count);
  const straight = workQueue(4 * count + 1),
    diagonal = workQueue(4 * count);
  let goalId = -1,
    goalX = 0,
    goalZ = 0;

  // Traverse each crossed grid edge, including both sides of an exact corner.
  function directPath(id: number, x: number, z: number) {
    const dx = goalX - x,
      dz = goalZ - z;
    const h = dx >= 0 ? east : west,
      v = dz >= 0 ? north : south;
    const strideX = cell / Math.abs(dx),
      strideZ = cell / Math.abs(dz);
    let tx = dx ? (minX + ((id % width) + Number(dx > 0)) * cell - x) / dx : Infinity;
    let tz = dz ? (minZ + (Math.floor(id / width) + Number(dz > 0)) * cell - z) / dz : Infinity;
    while (id !== goalId) {
      // At a goal on a cell boundary, stop crossing the axis already reached.
      const crossX = id % width !== goalId % width;
      const crossZ = Math.floor(id / width) !== Math.floor(goalId / width);
      const goX = crossX && (!crossZ || tx <= tz);
      const goZ = crossZ && (!crossX || tz <= tx);
      const d = goX && goZ ? 4 + h + 2 * (v - north) : goX ? h : v;
      if (!(edges[id]! & (1 << d))) return false;
      id += offsets[d]!;
      if (goX) tx += strideX;
      if (goZ) tz += strideZ;
    }
    return true;
  }

  return {
    retarget(goal) {
      goalX = goal.x;
      goalZ = goal.z;
      const target = index(goalX, goalZ);
      if (target === goalId) return false;
      goalId = target;
      distances.fill(Infinity);
      if (!walkable[target]) return true;
      distances[target] = 0;
      straight.head = diagonal.head = diagonal.end = 0;
      straight.end = 1;
      straight.ids[0] = target;
      straight.costs[0] = 0;
      while (straight.head < straight.end || diagonal.head < diagonal.end) {
        const queue =
          diagonal.head === diagonal.end ||
          (straight.head < straight.end &&
            straight.costs[straight.head]! <= diagonal.costs[diagonal.head]!)
            ? straight
            : diagonal;
        const id = queue.ids[queue.head]!,
          cost = queue.costs[queue.head++]!;
        if (cost !== distances[id]) continue;
        for (let d = 0; d < 8; d++) {
          const prev = id - offsets[d]!;
          if (!(edges[prev]! & (1 << d))) continue;
          const total = cost + (d < 4 ? cell : cell * Math.SQRT2);
          if (total >= distances[prev]!) continue;
          distances[prev] = total;
          nextCell[prev] = id;
          const out = d < 4 ? straight : diagonal;
          out.ids[out.end] = prev;
          out.costs[out.end++] = total;
        }
      }
      return true;
    },
    distanceAt(x, z) {
      return distances[index(x, z)] ?? Infinity;
    },
    directionAt(x, z, direct = true) {
      const id = index(x, z);
      if (!Number.isFinite(distances[id])) return null;
      const aimAtGoal = id === goalId || (direct && directPath(id, x, z));
      const next = nextCell[id]!;
      const dx = (aimAtGoal ? goalX : centerX(next)) - x;
      const dz = (aimAtGoal ? goalZ : centerZ(next)) - z;
      const length = Math.hypot(dx, dz);
      return length ? { dx: dx / length, dz: dz / length } : { dx: 0, dz: 0 };
    },
  };
}
