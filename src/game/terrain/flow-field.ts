import type { MapNavigation } from './map-document.ts';
import { areaBounds, areaContains } from './map-regions.ts';
import type { TerrainHazard, TerrainPoint, TerrainQuery, TerrainRect } from './terrain.ts';

/**
 * What a map tells the way-finding beyond its terrain (docs/architecture/MAP.md#내비게이션-힌트):
 * areas that cost more or less to cross or that paths keep out of, and links across ground the
 * grid does not join, such as a drop or a jump. A link only points the way; the body that follows
 * it must be able to make the crossing.
 */
export type FlowHints = Pick<MapNavigation, 'areas' | 'links'>;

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

/** A binary min-heap of cells by cost, for searches whose steps cost different amounts. */
function costHeap() {
  const ids: number[] = [],
    costs: number[] = [];
  function swap(a: number, b: number) {
    [ids[a], ids[b]] = [ids[b]!, ids[a]!];
    [costs[a], costs[b]] = [costs[b]!, costs[a]!];
  }
  return {
    get size() {
      return ids.length;
    },
    clear() {
      ids.length = costs.length = 0;
    },
    push(id: number, cost: number) {
      ids.push(id);
      costs.push(cost);
      for (let i = ids.length - 1; i > 0;) {
        const parent = (i - 1) >> 1;
        // Ties keep a fixed order: the lower cell first, so a search repeats exactly.
        if (costs[parent]! < cost || (costs[parent] === cost && ids[parent]! <= id)) break;
        swap(i, parent);
        i = parent;
      }
    },
    pop(): [number, number] {
      const top: [number, number] = [ids[0]!, costs[0]!];
      const lastId = ids.pop()!,
        lastCost = costs.pop()!;
      if (ids.length) {
        ids[0] = lastId;
        costs[0] = lastCost;
        for (let i = 0; ;) {
          const left = 2 * i + 1,
            right = left + 1;
          let least = i;
          const before = (a: number, b: number) =>
            costs[a]! < costs[b]! || (costs[a] === costs[b] && ids[a]! < ids[b]!);
          if (left < ids.length && before(left, least)) least = left;
          if (right < ids.length && before(right, least)) least = right;
          if (least === i) break;
          swap(i, least);
          i = least;
        }
      }
      return top;
    },
  };
}

const graphs = new WeakMap<
  TerrainQuery,
  { shapes: TerrainQuery['shapes']; byMovement: Map<string, ReturnType<typeof bakeGraph>> }
>();

/** Test the portions of a segment inside authored hazard rectangles, including overlaid mire. */
function crossesPit(
  map: TerrainQuery,
  hazards: readonly TerrainHazard[],
  x: number,
  z: number,
  dx: number,
  dz: number,
) {
  if (!hazards.length) return false;
  const cuts: number[] = [];
  for (const shape of hazards) {
    let enter = 0,
      leave = 1;
    if (dx) {
      const a = (shape.x - shape.halfX - x) / dx,
        b = (shape.x + shape.halfX - x) / dx;
      enter = Math.max(enter, Math.min(a, b));
      leave = Math.min(leave, Math.max(a, b));
    } else if (Math.abs(x - shape.x) > shape.halfX) continue;
    if (dz) {
      const a = (shape.z - shape.halfZ - z) / dz,
        b = (shape.z + shape.halfZ - z) / dz;
      enter = Math.max(enter, Math.min(a, b));
      leave = Math.min(leave, Math.max(a, b));
    } else if (Math.abs(z - shape.z) > shape.halfZ) continue;
    if (enter <= leave) cuts.push(enter, leave);
  }
  cuts.sort((a, b) => a - b);
  const pit = (t: number) => map.hazardAt(x + t * dx, z + t * dz) === 'pit';
  return cuts.some((t, i) => pit(t) || (i > 0 && pit((t + cuts[i - 1]!) / 2)));
}

/** A stride wholly outside or strictly inside a rectangle cannot cross its boundary. */
function nearBoundary(shape: TerrainRect, x: number, z: number, dx: number, dz: number) {
  const ax = Math.min(x, x + dx),
    bx = Math.max(x, x + dx),
    az = Math.min(z, z + dz),
    bz = Math.max(z, z + dz);
  const left = shape.x - shape.halfX,
    right = shape.x + shape.halfX;
  const bottom = shape.z - shape.halfZ,
    top = shape.z + shape.halfZ;
  return (
    bx >= left &&
    ax <= right &&
    bz >= bottom &&
    az <= top &&
    (ax <= left || bx >= right || az <= bottom || bz >= top)
  );
}

function bakeGraph(map: TerrainQuery, cell: number, step: number, drop: number, radius: number) {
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
  const probes = [{ x: 0, z: 0 }];
  if (radius)
    for (let d = 0; d < 8; d++) {
      const reach = d < 4 ? radius : radius * Math.SQRT1_2;
      probes.push({ x: ix[d]! * reach, z: iz[d]! * reach });
    }
  function walkablePoint(x: number, z: number) {
    return map.standable(x, z, map.boxesClear ? map.supportAt(x, z, -Infinity) : Infinity);
  }
  for (let id = 0; id < count; id++) {
    const x = centerX(id),
      z = centerZ(id);
    floor[id] = map.supportAt(x, z, -Infinity);
    if (
      map.hazardAt(x, z) === 'pit' ||
      map.boxesClear?.(x, z, floor[id]!, radius) === false ||
      !probes.every((p) => walkablePoint(x + p.x, z + p.z))
    )
      continue;
    walkable[id] = 1;
  }
  // Check whole hill and box cells: slope and headroom can change inside their footprint.
  const surfaceEdges = new Uint8Array(count);
  const hazardEdges = new Uint8Array(count);
  const hazards =
    map.shapes?.filter((shape): shape is TerrainHazard => shape.kind === 'hazard') ?? [];
  for (const shape of map.shapes ?? []) {
    const hazard = shape.kind === 'hazard';
    if (hazard && shape.effect !== 'pit') continue;
    const margin = cell + (hazard ? 0 : radius);
    const x0 = shape.x - shape.halfX,
      x1 = shape.x + shape.halfX;
    const z0 = shape.z - shape.halfZ,
      z1 = shape.z + shape.halfZ;
    for (
      let row = Math.max(0, Math.floor((z0 - margin - minZ) / cell));
      row < depth && center(minZ, maxZ, row) <= z1 + margin;
      row++
    ) {
      for (
        let col = Math.max(0, Math.floor((x0 - margin - minX) / cell));
        col < width && center(minX, maxX, col) <= x1 + margin;
        col++
      ) {
        const id = row * width + col,
          x = centerX(id),
          z = centerZ(id);
        if (shape.kind === 'hill' || 'bottom' in shape) {
          surfaceEdges[id] = 0xff;
          continue;
        }
        if (x > x0 + margin && x < x1 - margin && z > z0 + margin && z < z1 - margin && !hazard)
          continue;
        if (hazard) hazardEdges[id] = 1;
        else
          for (let d = 0; d < 8; d++) {
            if (
              probes.some((p) =>
                nearBoundary(shape, x + p.x, z + p.z, cell * ix[d]!, cell * iz[d]!),
              )
            )
              surfaceEdges[id]! |= 1 << d;
          }
      }
    }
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
      if (hazardEdges[id] && crossesPit(map, hazards, x, z, dx, dz)) continue;
      if (!map.shapes && map.hazardAt(x + dx / 2, z + dz / 2) === 'pit') continue;
      if (!map.shapes || surfaceEdges[id]! & (1 << d)) {
        const feet = floor[id]! + Math.max(0, step - map.limits.step);
        const end = map.move({ x, z }, dx, dz, feet, radius);
        if (Math.hypot(end.x - x - dx, end.z - z - dz) >= 1e-10) continue;
      }
      edges[id]! |= 1 << d;
    }
  }

  function nearest(goal: TerrainPoint) {
    if (!count) return -1;
    const root = index(
      Math.max(minX, Math.min(maxX, goal.x)),
      Math.max(minZ, Math.min(maxZ, goal.z)),
    );
    const col = root % width,
      row = Math.floor(root / width);
    let best = -1,
      distance = Infinity;
    function visit(i: number, j: number) {
      if (i < 0 || i >= width || j < 0 || j >= depth) return;
      const id = i + j * width;
      if (!walkable[id]) return;
      const squared = (centerX(id) - goal.x) ** 2 + (centerZ(id) - goal.z) ** 2;
      if (squared < distance) {
        best = id;
        distance = squared;
      }
    }
    for (let ring = 0; ring < Math.max(width, depth); ring++) {
      for (let i = Math.max(0, col - ring); i <= Math.min(width - 1, col + ring); i++) {
        visit(i, row - ring);
        if (ring) visit(i, row + ring);
      }
      for (let j = Math.max(0, row - ring + 1); j <= Math.min(depth - 1, row + ring - 1); j++) {
        visit(col - ring, j);
        visit(col + ring, j);
      }
      // Bound the distance to any unvisited centre by its closest unvisited row or column.
      const outside = Math.min(
        col - ring > 0 ? goal.x - centerX(col - ring - 1) : Infinity,
        col + ring + 1 < width ? centerX(col + ring + 1) - goal.x : Infinity,
        row - ring > 0 ? goal.z - centerZ((row - ring - 1) * width) : Infinity,
        row + ring + 1 < depth ? centerZ((row + ring + 1) * width) - goal.z : Infinity,
      );
      if (best >= 0 && outside * outside >= distance) break;
    }
    return best;
  }

  return {
    minX,
    minZ,
    nearest,
    width,
    count,
    centerX,
    centerZ,
    index,
    offsets,
    walkable,
    edges,
    hazards,
  };
}

/**
 * `hints`: the map's navigation hints. Without them every step costs its length and the search
 * keeps to two queues; with them a heap orders steps of any cost.
 */
export function createFlowField(
  map: TerrainQuery,
  {
    cell = 0.5,
    step = map.limits.step,
    drop = 3,
    radius = 0,
    hints,
  }: {
    cell?: number;
    step?: number;
    drop?: number;
    radius?: number;
    hints?: FlowHints;
  } = {},
): FlowField {
  if (!Number.isFinite(cell) || cell <= 0 || !(step >= 0 && drop >= 0 && radius >= 0))
    throw new RangeError('Invalid flow field dimensions or movement limits');
  let cache = graphs.get(map);
  if (!cache || cache.shapes !== map.shapes) {
    cache = { shapes: map.shapes, byMovement: new Map() };
    graphs.set(map, cache);
  }
  const key = [cell, step, drop, radius].join('/');
  let graph = cache.byMovement.get(key);
  if (!graph) {
    graph = bakeGraph(map, cell, step, drop, radius);
    cache.byMovement.set(key, graph);
  }
  const {
    minX,
    minZ,
    nearest,
    width,
    count,
    centerX,
    centerZ,
    index,
    offsets,
    walkable,
    edges,
    hazards,
  } = graph;

  const distances = new Float64Array(count).fill(Infinity);
  const nextCell = new Int32Array(count);
  const weighed = !!(hints?.areas?.length || hints?.links?.length);
  const straight = workQueue(weighed ? 0 : 4 * count + 1),
    diagonal = workQueue(weighed ? 0 : 4 * count);
  let goalId = -1,
    goalX = 0,
    goalZ = 0;

  // What a cell costs to cross, as a share of its length: 1 plain, Infinity kept out of.
  const weight = weighed ? new Float64Array(count).fill(1) : undefined;
  for (const { area, cost = 1, blocked } of hints?.areas ?? []) {
    const box = areaBounds(area);
    const first = Math.max(0, Math.floor((box.minX - minX) / cell)),
      last = Math.min(width - 1, Math.floor((box.maxX - minX) / cell));
    const depth = count / Math.max(1, width);
    const low = Math.max(0, Math.floor((box.minZ - minZ) / cell)),
      high = Math.min(depth - 1, Math.floor((box.maxZ - minZ) / cell));
    for (let j = low; j <= high; j++)
      for (let i = first; i <= last; i++) {
        const id = j * width + i;
        if (areaContains(area, { x: centerX(id), z: centerZ(id) }))
          weight![id] = blocked ? Infinity : cost;
      }
  }
  // Links by the cell they lead into, as the search runs from the goal back to every start.
  const linksInto = new Map<number, { from: number; cost: number }[]>();
  for (const link of hints?.links ?? []) {
    const ends = [link.from, link.to].map((point) => index(point.x, point.z));
    const [from, to] = ends as [number, number];
    if (from < 0 || to < 0 || from === to || !walkable[from] || !walkable[to]) continue;
    const cost = link.cost ?? Math.hypot(link.to.x - link.from.x, link.to.z - link.from.z);
    const add = (a: number, b: number) => {
      const list = linksInto.get(b);
      if (list) list.push({ from: a, cost });
      else linksInto.set(b, [{ from: a, cost }]);
    };
    add(from, to);
    if (link.both) add(to, from);
  }
  const heap = weighed ? costHeap() : undefined;

  /**
   * The search from the goal when steps cost what the hints make them. No way enters a blocked
   * cell, but one leads out of it, so a body pushed or cutting a corner into one finds its way
   * back. A goal in a blocked cell is still reached.
   */
  function searchWeighed(target: number) {
    heap!.clear();
    heap!.push(target, 0);
    while (heap!.size) {
      const [id, cost] = heap!.pop();
      if (cost !== distances[id]) continue;
      const here = weight![id]!;
      if (here === Infinity && id !== target) continue;
      const into = here === Infinity ? 1 : here;
      for (let d = 0; d < 8; d++) {
        const prev = id - offsets[d]!;
        if (!(edges[prev]! & (1 << d))) continue;
        const from = weight![prev]!;
        const share = from === Infinity ? into : (into + from) / 2;
        const total = cost + (d < 4 ? cell : cell * Math.SQRT2) * share;
        if (total >= distances[prev]!) continue;
        distances[prev] = total;
        nextCell[prev] = id;
        heap!.push(prev, total);
      }
      for (const link of linksInto.get(id) ?? []) {
        const total = cost + link.cost;
        if (total >= distances[link.from]!) continue;
        distances[link.from] = total;
        nextCell[link.from] = id;
        heap!.push(link.from, total);
      }
    }
  }

  // Traverse each crossed grid edge, including both sides of an exact corner.
  function directPath(startId: number, x: number, z: number) {
    let id = startId;
    const dx = goalX - x,
      dz = goalZ - z;
    const h = dx >= 0 ? east : west,
      v = dz >= 0 ? north : south;
    const strideX = cell / Math.abs(dx),
      strideZ = cell / Math.abs(dz);
    let tx = dx ? (minX + ((id % width) + Number(dx > 0)) * cell - x) / dx : Infinity;
    let tz = dz ? (minZ + (Math.floor(id / width) + Number(dz > 0)) * cell - z) / dz : Infinity;
    if (weight && weight[id] !== 1) return false;
    while (id !== goalId) {
      // At a goal on a cell boundary, stop crossing the axis already reached.
      const crossX = id % width !== goalId % width;
      const crossZ = Math.floor(id / width) !== Math.floor(goalId / width);
      const goX = crossX && (!crossZ || tx <= tz);
      const goZ = crossZ && (!crossX || tz <= tx);
      const d = goX && goZ ? 4 + h + 2 * (v - north) : goX ? h : v;
      if (!(edges[id]! & (1 << d))) return false;
      id += offsets[d]!;
      if (weight && weight[id] !== 1) return false;
      if (goX) tx += strideX;
      if (goZ) tz += strideZ;
    }
    return true;
  }

  return {
    retarget(goal) {
      goalX = goal.x;
      goalZ = goal.z;
      let target = index(goalX, goalZ);
      if (
        !walkable[target] ||
        map.hazardAt(goalX, goalZ) === 'pit' ||
        map.boxesClear?.(goalX, goalZ, map.supportAt(goalX, goalZ, -Infinity), radius) === false ||
        !map.standable(goalX, goalZ, map.supportAt(goalX, goalZ, -Infinity))
      ) {
        target = nearest(goal);
        if (target >= 0) {
          goalX = centerX(target);
          goalZ = centerZ(target);
        }
      }
      if (target === goalId) return false;
      goalId = target;
      distances.fill(Infinity);
      if (!walkable[target]) return true;
      distances[target] = 0;
      if (weighed) {
        searchWeighed(target);
        return true;
      }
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
      // A link or a cheap area may make the way cost less than the straight line; then the
      // field knows better.
      const shortcut = weighed && distances[id]! + 2 * cell < Math.hypot(goalX - x, goalZ - z);
      const aimAtGoal =
        id === goalId ||
        (direct &&
          !shortcut &&
          directPath(id, x, z) &&
          !crossesPit(map, hazards, x, z, goalX - x, goalZ - z));
      const next = nextCell[id]!;
      const dx = (aimAtGoal ? goalX : centerX(next)) - x;
      const dz = (aimAtGoal ? goalZ : centerZ(next)) - z;
      const length = Math.hypot(dx, dz);
      return length ? { dx: dx / length, dz: dz / length } : { dx: 0, dz: 0 };
    },
  };
}
