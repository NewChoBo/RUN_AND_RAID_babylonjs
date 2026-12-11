import type { CombatantView } from '../combat/combat-state.ts';
import type { VisionRules } from './vision.ts';

/** The ground a vision grid covers: its extent and height. */
export interface VisionGround {
  readonly bounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  };
  groundAt(x: number, z: number): number;
}

type Observer = Pick<CombatantView, 'team' | 'x' | 'z' | 'floor' | 'respawn'>;

/** What one side sees, cell by cell (docs/architecture/COMBAT.md#시야). */
export interface VisionGrid {
  /** Cell (c, r) is centred at (minX + (c + 0.5) * cell, minZ + (r + 0.5) * cell). */
  readonly minX: number;
  readonly minZ: number;
  readonly cell: number;
  readonly columns: number;
  readonly rows: number;
  /** Fixed centre heights, indexed by r * columns + c, rows from -Z to +Z. */
  readonly heights: Float32Array;
  /** Per cell: 2 seen now, 1 seen before, 0 never seen. */
  readonly state: Uint8Array;
  /** Rises each time state changes. */
  readonly version: number;
  /** Refresh on a change of observer cell, floor or standing status. Returns whether state changed. */
  update(combatants: readonly Observer[], team: number): boolean;
  /** Whether the cell under (x, z) is seen now. False outside the grid. */
  seen(x: number, z: number): boolean;
}

export function createVisionGrid(
  ground: VisionGround,
  { radius }: VisionRules,
  { cell = 0.5 }: { cell?: number } = {},
): VisionGrid {
  const { minX, maxX, minZ, maxZ } = ground.bounds;
  if (![maxX - minX, maxZ - minZ, cell].every((v) => Number.isFinite(v) && v > 0)) {
    throw new RangeError('Vision extents and cell size must be positive and finite');
  }
  const columns = Math.ceil((maxX - minX) / cell);
  const rows = Math.ceil((maxZ - minZ) / cell);
  const heights = new Float32Array(columns * rows);
  const blockers = new Float32Array(heights.length);
  let highest = -Infinity;
  const inset = cell * 0.49999;
  for (let r = 0; r < rows; r++) {
    const z = minZ + (r + 0.5) * cell;
    for (let c = 0; c < columns; c++) {
      const x = minX + (c + 0.5) * cell;
      const i = r * columns + c;
      heights[i] = ground.groundAt(x, z);
      blockers[i] = Math.max(
        heights[i],
        ground.groundAt(x - inset, z - inset),
        ground.groundAt(x - inset, z + inset),
        ground.groundAt(x + inset, z - inset),
        ground.groundAt(x + inset, z + inset),
      );
      highest = Math.max(highest, blockers[i]);
    }
  }

  // Walk boundary crossings in ray order. The lower end of each interval decides whether
  // the ray dips below the baked surface anywhere between entering and leaving the cell.
  function clearRay(x: number, z: number, eye: number, c: number, r: number, mark: number) {
    if (Math.min(eye, mark) >= highest) return true;
    let col = Math.floor(x);
    let row = Math.floor(z);
    const dx = c + 0.5 - x;
    const dz = r + 0.5 - z;
    const sx = Math.sign(dx);
    const sz = Math.sign(dz);
    const strideX = 1 / Math.abs(dx);
    const strideZ = 1 / Math.abs(dz);
    let crossX = dx === 0 ? Infinity : Math.abs(col + Number(dx > 0) - x) * strideX;
    let crossZ = dz === 0 ? Infinity : Math.abs(row + Number(dz > 0) - z) * strideZ;
    while (col !== c || row !== r) {
      const enter = Math.min(crossX, crossZ);
      if (crossX === enter) {
        col += sx;
        crossX += strideX;
      }
      if (crossZ === enter) {
        row += sz;
        crossZ += strideZ;
      }
      if (col === c && row === r) break;
      if (col < 0 || col >= columns || row < 0 || row >= rows) continue;
      const t = mark >= eye ? enter : Math.min(crossX, crossZ);
      if (blockers[row * columns + col]! > eye + (mark - eye) * t) return false;
    }
    return true;
  }

  const state = new Uint8Array(heights.length);
  const visible = new Uint8Array(heights.length);
  let previous = new Int32Array(heights.length);
  let next = new Int32Array(heights.length);
  let previousCount = 0;
  let nextCount = 0;
  const reach = radius / cell;
  const observers: { c: number; r: number; floor: number }[] = [];
  let version = 0;

  function reveal(body: Observer) {
    const x = (body.x - minX) / cell;
    const z = (body.z - minZ) / cell;
    const col = Math.floor(x);
    const row = Math.floor(z);
    const firstCol = Math.max(0, Math.min(col, Math.ceil(x - reach - 0.5)));
    const lastCol = Math.min(columns - 1, Math.max(col, Math.floor(x + reach - 0.5)));
    const firstRow = Math.max(0, Math.min(row, Math.ceil(z - reach - 0.5)));
    const lastRow = Math.min(rows - 1, Math.max(row, Math.floor(z + reach - 0.5)));
    for (let r = firstRow; r <= lastRow; r++) {
      const dz = r + 0.5 - z;
      for (let c = firstCol; c <= lastCol; c++) {
        const i = r * columns + c;
        if (visible[i]) continue;
        const dx = c + 0.5 - x;
        if (c !== col || r !== row) {
          if (dx * dx + dz * dz > reach * reach) continue;
          if (!clearRay(x, z, body.floor + 1.5, c, r, heights[i]! + 1)) continue;
        }
        visible[i] = 1;
        next[nextCount++] = i;
      }
    }
  }

  return {
    minX,
    minZ,
    cell,
    columns,
    rows,
    heights,
    state,
    get version() {
      return version;
    },
    update(combatants, team) {
      let count = 0;
      let dirty = false;
      for (const body of combatants) {
        if (body.team !== team || body.respawn) continue;
        const c = Math.floor((body.x - minX) / cell);
        const r = Math.floor((body.z - minZ) / cell);
        const cached = observers[count];
        if (!cached) {
          observers.push({ c, r, floor: body.floor });
          dirty = true;
        } else if (cached.c !== c || cached.r !== r || cached.floor !== body.floor) {
          // A reordered roster still describes the same observers. Match its remaining entries
          // until a real change is found, then just record the new order for the next update.
          let match = count + 1;
          while (!dirty && match < observers.length) {
            const other = observers[match]!;
            if (other.c === c && other.r === r && other.floor === body.floor) break;
            match++;
          }
          if (!dirty && match < observers.length) {
            observers[count] = observers[match]!;
            observers[match] = cached;
          } else {
            cached.c = c;
            cached.r = r;
            cached.floor = body.floor;
            dirty = true;
          }
        }
        count++;
      }
      if (!dirty && count === observers.length) return false;
      observers.length = count;
      for (const body of combatants) {
        if (body.team === team && !body.respawn) reveal(body);
      }
      let changed = false;
      for (let k = 0; k < previousCount; k++) {
        const i = previous[k]!;
        if (!visible[i]) {
          state[i] = 1;
          changed = true;
        }
      }
      for (let k = 0; k < nextCount; k++) {
        const i = next[k]!;
        changed ||= state[i] !== 2;
        state[i] = 2;
        visible[i] = 0;
      }
      const spare = previous;
      previous = next;
      next = spare;
      previousCount = nextCount;
      nextCount = 0;
      if (changed) version++;
      return changed;
    },
    seen(x, z) {
      const c = Math.floor((x - minX) / cell);
      const r = Math.floor((z - minZ) / cell);
      return c >= 0 && c < columns && r >= 0 && r < rows && state[r * columns + c] === 2;
    },
  };
}
