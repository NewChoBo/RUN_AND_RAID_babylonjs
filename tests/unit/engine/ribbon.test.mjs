import assert from 'node:assert/strict';
import test from 'node:test';
import { ribbonEdges } from '@run-and-raid/engine-core/runtime/ribbon.ts';

const at = (x, y, z) => ({ x, y, z });

test('a ribbon spreads sideways along the ground, half its width each way, from the middle of its points', () => {
  const { count, middle, edges } = ribbonEdges({ points: [at(0, 0, 0), at(0, 0, 2)] }, 2);
  assert.equal(count, 2);
  assert.deepEqual(middle, at(0, 0, 1));
  // Heading +Z, the left edge is +X.
  assert.deepEqual(Array.from(edges), [1, 0, -1, -1, 0, -1, 1, 0, 1, -1, 0, 1]);
});

test('a point with an offset spreads along it instead, and a closed line repeats its first point', () => {
  const points = [at(0, 0, 0), at(2, 0, 0), at(2, 0, 2)];
  const { count, edges } = ribbonEdges(
    { points, offsets: [at(0, 1, 0), at(0, 1, 0), at(0, 1, 0)], closed: true },
    5,
  );
  assert.equal(count, 4);
  const middle = at(4 / 3, 0, 2 / 3);
  const first = [-middle.x, 1, -middle.z, -middle.x, -1, -middle.z].map(Math.fround);
  assert.deepEqual(Array.from(edges.subarray(0, 6)), first);
  assert.deepEqual(Array.from(edges.subarray(18, 24)), first);
});
