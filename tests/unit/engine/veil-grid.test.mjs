import assert from 'node:assert/strict';
import test from 'node:test';
import { veilGrid, veilLift } from '@run-and-raid/engine-core/runtime/veil-grid.ts';

test('the veil sheet has a vertex at each cell centre, lifted over the ground, and two triangles per four centres', () => {
  const { count, positions, indices } = veilGrid({
    minX: -2,
    minZ: 10,
    cell: 2,
    columns: 3,
    rows: 2,
    heights: [0, 0, 1, 0, 2, 0],
  });
  assert.equal(count, 6);
  // The second cell of the second row: column 1, row 1, height 2.
  assert.deepEqual(
    Array.from(positions.subarray(4 * 3, 4 * 3 + 3)),
    [1, 2 + veilLift, 13].map(Math.fround),
  );
  assert.deepEqual([...indices], [0, 3, 1, 1, 3, 4, 1, 4, 2, 2, 4, 5]);
});

test('a veil one cell wide has vertices and no triangles', () => {
  const { positions, indices } = veilGrid({
    minX: 0,
    minZ: 0,
    cell: 1,
    columns: 1,
    rows: 3,
    heights: [0, 0, 0],
  });
  assert.equal(positions.length, 9);
  assert.equal(indices.length, 0);
});
