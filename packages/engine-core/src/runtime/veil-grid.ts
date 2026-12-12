import type { VeilDraw } from '../contract/frame.ts';

/** How far above the ground the veil lies, so it never fights the ground for depth. */
export const veilLift = 0.1;

/**
 * The sheet of a veil draw: one vertex at each cell centre, at the cell's ground height plus
 * `veilLift`, and two triangles between each four neighbouring centres. Where the ground steps up
 * to a ledge or a wall the sheet climbs with it. Every driver that draws the veil as a mesh uses it.
 */
export function veilGrid({ minX, minZ, cell, columns, rows, heights }: VeilDraw) {
  const count = columns * rows;
  const positions = new Float32Array(count * 3);
  for (let id = 0; id < count; id++) {
    positions[id * 3] = minX + ((id % columns) + 0.5) * cell;
    positions[id * 3 + 1] = heights[id]! + veilLift;
    positions[id * 3 + 2] = minZ + (Math.floor(id / columns) + 0.5) * cell;
  }
  const indices = new Uint32Array(Math.max(0, (columns - 1) * (rows - 1) * 6));
  let at = 0;
  for (let r = 0; r + 1 < rows; r++)
    for (let c = 0; c + 1 < columns; c++) {
      const a = r * columns + c;
      indices.set([a, a + columns, a + 1, a + 1, a + columns, a + columns + 1], at);
      at += 6;
    }
  return { count, positions, indices };
}
