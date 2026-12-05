import assert from 'node:assert/strict';
import test from 'node:test';
import { ringRatio } from '@run-and-raid/engine-driver-babylon/draws.ts';

test('a ring that grows every frame reuses a short ladder of band shares', () => {
  const shares = new Set();
  // A burst ring: 0.06 m thick, its radius growing smoothly from 0.4 m to 4 m.
  for (let frame = 0; frame <= 600; frame++) shares.add(ringRatio(0.06 / (0.4 + frame * 0.006)));
  assert.ok(shares.size <= 25, `${shares.size} tori`);
  // Close to the asked share: within the ladder's half step.
  for (const share of [0.006, 0.03, 0.15, 0.6])
    assert.ok(Math.abs(Math.log(ringRatio(share) / share)) <= Math.log(1.12) / 2 + 1e-9);
});

test('a band too thin, or a radius of zero, keeps a finite share', () => {
  for (const share of [0, 1e-9, Infinity, Number.NaN, 5]) {
    const ratio = ringRatio(share);
    assert.ok(Number.isFinite(ratio) && ratio > 0 && ratio <= 1, String(share));
  }
});
