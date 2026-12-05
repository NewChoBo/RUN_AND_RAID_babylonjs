import type { CustomDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import { veilDraw, type VeilParams } from '@run-and-raid/engine-core/contract/veil.ts';

/** What one side sees, cell by cell: the part of a vision grid the veil reads. */
export interface VeilGrid {
  /** Cell (c, r) has its centre at (minX + (c + 0.5) * cell, minZ + (r + 0.5) * cell). */
  readonly minX: number;
  readonly minZ: number;
  readonly cell: number;
  readonly columns: number;
  readonly rows: number;
  /** Ground height at each cell centre, index r * columns + c. */
  readonly heights: Float32Array;
  /** Per cell: 2 seen now, 1 seen before, 0 never seen. */
  readonly state: Uint8Array;
}

/** A vision grid as screens read it: its cells and whether the ground at a point is seen now. */
export interface SightGrid extends VeilGrid {
  /** Rises each time `state` changes. */
  readonly version: number;
  seen(x: number, z: number): boolean;
}

/** How the veil looks: its colour and how dark ground is that was never seen or seen before. */
export const veilLook = {
  color: '#050907',
  never: 0.92,
  before: 0.62,
  /** Metres inside the sight radius over which seen ground darkens towards its edge. */
  edge: 2.5,
  /** Seconds for a cell to settle halfway to its new shade. */
  halfLife: 0.08,
};

const smoothstep = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/**
 * The fog of war over the ground: each cell darkens by what its side has seen of it, softened
 * across its neighbours so cell edges do not show as steps, eased over a few frames so ground does
 * not snap between light and dark, and fading into the fog near the edge of sight.
 */
export function createVeil(grid: SightGrid, radius: number) {
  const { minX, minZ, cell, columns, rows } = grid;
  const count = columns * rows;
  const shade = new Float32Array(count);
  /** Darkness by what was seen, softened: it changes only when the grid does. */
  const base = new Float32Array(count);
  const target = new Float32Array(count);
  const rowsOf = new Float32Array(count);
  const params: VeilParams = { minX, minZ, cell, columns, rows, color: veilLook.color };
  const local = { heights: grid.heights, shade, version: 0 };
  let gridVersion = -1;
  let started = false;
  let settled = false;
  const levelOf = (seen: number) =>
    seen === 2 ? 0 : seen === 1 ? veilLook.before : veilLook.never;

  /** Soften the darkness by what was seen with a 1-2-1 blur along each axis. */
  function soften() {
    const { state } = grid;
    for (let r = 0; r < rows; r++) {
      const row = r * columns;
      for (let c = 0; c < columns; c++) {
        const left = levelOf(state[row + Math.max(0, c - 1)]!);
        const right = levelOf(state[row + Math.min(columns - 1, c + 1)]!);
        rowsOf[row + c] = (left + 2 * levelOf(state[row + c]!) + right) / 4;
      }
    }
    for (let r = 0; r < rows; r++) {
      const below = Math.max(0, r - 1) * columns;
      const above = Math.min(rows - 1, r + 1) * columns;
      const row = r * columns;
      for (let c = 0; c < columns; c++)
        base[row + c] = (rowsOf[below + c]! + 2 * rowsOf[row + c]! + rowsOf[above + c]!) / 4;
    }
    target.set(base);
  }

  /** Seen ground darkens towards the edge of sight, around each eye. */
  function edge(eyes: readonly { readonly x: number; readonly z: number }[]) {
    const { state } = grid;
    const inner = Math.max(0, radius - veilLook.edge);
    const span = radius - inner || 1;
    for (const eye of eyes) {
      const firstCol = Math.max(0, Math.floor((eye.x - radius - minX) / cell) - 1);
      const lastCol = Math.min(columns - 1, Math.floor((eye.x + radius - minX) / cell) + 1);
      const firstRow = Math.max(0, Math.floor((eye.z - radius - minZ) / cell) - 1);
      const lastRow = Math.min(rows - 1, Math.floor((eye.z + radius - minZ) / cell) + 1);
      for (let r = firstRow; r <= lastRow; r++)
        for (let c = firstCol; c <= lastCol; c++) {
          const id = r * columns + c;
          if (state[id] !== 2) continue;
          let near = Infinity;
          const x = minX + (c + 0.5) * cell;
          const z = minZ + (r + 0.5) * cell;
          for (const other of eyes) near = Math.min(near, Math.hypot(x - other.x, z - other.z));
          target[id] = Math.max(base[id]!, veilLook.before * smoothstep((near - inner) / span));
        }
    }
  }

  return {
    /**
     * This frame's veil draw. `eyes`: where the bodies the side sees from are drawn. `dt`: seconds
     * since the last frame; the veil jumps to its shade with `reducedMotion`.
     */
    draw(
      eyes: readonly { readonly x: number; readonly z: number }[],
      dt: number,
      reducedMotion: boolean,
    ): CustomDraw {
      if (grid.version !== gridVersion) {
        gridVersion = grid.version;
        soften();
      }
      edge(eyes);
      const snap = !started || reducedMotion;
      const keep = snap ? 0 : Math.pow(0.5, dt / veilLook.halfLife);
      let moved = false;
      for (let id = 0; id < count; id++) {
        const to = target[id]!;
        const from = shade[id]!;
        if (from === to) continue;
        shade[id] = Math.abs(to - from) < 0.004 ? to : to + (from - to) * keep;
        moved = true;
      }
      started = true;
      if (moved || !settled) local.version++;
      settled = !moved;
      return veilDraw(params, local);
    },
  };
}
