import assert from 'node:assert/strict';
import test from 'node:test';
import { poseSamples } from '../../../packages/engine-driver-babylon-lite/src/models.ts';

const regions = ['', 'upper'];
const takeOf = new Map([
  ['run', 'run'],
  ['idle', 'idle'],
  ['slash', 'slash'],
  ['jog', 'run'],
]);
const groups = new Map([
  ['run', { duration: 1 }],
  ['idle', { duration: 2 }],
  ['slash', { duration: 0.5 }],
]);
const masks = new Map([
  ['', { name: 'lower' }],
  ['upper', { name: 'upper' }],
]);
const samples = (layers) =>
  poseSamples(layers, regions, takeOf, groups, masks).map(({ take, seconds, mask, weight }) => [
    take,
    Math.round(seconds * 1000) / 1000,
    mask?.name ?? 'all',
    Math.round(weight * 1000) / 1000,
  ]);

test('Lite keeps the legs running under an upper-body swing instead of resting them', () => {
  assert.deepEqual(
    samples([
      { clip: 'run', seconds: 1.25, loop: true, weight: 1 },
      { clip: 'slash', seconds: 0.2, loop: false, weight: 1, mask: 'upper' },
    ]),
    [
      ['run', 0.25, 'lower', 1],
      ['slash', 0.2, 'upper', 1],
    ],
  );
});

test('Lite blends a fading layer over the one below it in each region', () => {
  // Halfway into a swing the run shows half on the upper body, all on the legs.
  assert.deepEqual(
    samples([
      { clip: 'run', seconds: 0.5, loop: true, weight: 1 },
      { clip: 'slash', seconds: 0.6, loop: false, weight: 0.5, mask: 'upper' },
    ]),
    [
      ['run', 0.5, 'lower', 1],
      ['run', 0.5, 'upper', 0.5],
      ['slash', 0.5, 'upper', 0.5],
    ],
  );
  // A whole-body cross-fade is sampled once per clip with no mask; an alias reads its take.
  assert.deepEqual(
    samples([
      { clip: 'idle', seconds: 3, loop: true, weight: 1 },
      { clip: 'jog', seconds: 0.1, loop: true, weight: 0.25 },
    ]),
    [
      ['idle', 1, 'all', 0.75],
      ['run', 0.1, 'all', 0.25],
    ],
  );
});

test('Lite drops layers it cannot show: unknown clips, no weight, and those covered from above', () => {
  assert.deepEqual(
    samples([
      { clip: 'idle', seconds: 0, loop: true, weight: 1 },
      { clip: 'missing', seconds: 0, loop: true, weight: 1 },
      { clip: 'slash', seconds: 0, loop: false, weight: 0 },
      { clip: 'run', seconds: 0, loop: true, weight: 1 },
    ]),
    [['run', 0, 'all', 1]],
  );
});
