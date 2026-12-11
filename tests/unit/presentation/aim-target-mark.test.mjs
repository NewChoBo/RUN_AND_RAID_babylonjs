import assert from 'node:assert/strict';
import test from 'node:test';
import { aimGuideStyle } from '#presentation/combat/aim/aim-guide.ts';
import { aimedCombatant, aimTargetMarkDraws } from '#presentation/combat/aim/target-mark.ts';

const aim = (overrides = {}) => ({
  kind: 'target',
  skill: 1,
  status: 'ready',
  origin: { x: 0, z: 0 },
  point: { x: 0, z: 5 },
  range: 7,
  radius: 0,
  distance: 5,
  target: 3,
  ...overrides,
});
const camera = { eye: { x: 0, y: 5, z: -8 }, look: { x: 0, y: 1, z: 4 } };
const body = { position: { x: 2, y: 0, z: 5 }, top: 2.4 };

test('the body an aim is on gets a thick ring at its feet and an arrow down at it over its bar', () => {
  assert.equal(aimedCombatant(aim()), 3);
  assert.equal(aimedCombatant(aim({ target: 'wagon' })), undefined);
  assert.equal(aimedCombatant(null), undefined);

  const draws = aimTargetMarkDraws(aim(), body, camera, 0, true);
  const [ring, ...arrow] = draws;
  const { color } = aimGuideStyle(aim());
  assert.equal(ring.kind, 'ring');
  assert.deepEqual([ring.center.x, ring.center.z], [2, 5]);
  // Wider and bolder than the team ring under every runner (0.94 m across, 0.05 m thick).
  assert.ok(2 * ring.radius > 1.1 && ring.thickness >= 0.1);
  assert.equal(arrow.length, 2);
  for (const beam of [ring, ...arrow]) assert.equal(beam.ink.color, color);
  // Both arms meet at one tip over the body, above the bar, and spread across the view.
  const [left, right] = arrow;
  assert.deepEqual(left.to, right.to);
  assert.deepEqual([left.to.x, left.to.z], [2, 5]);
  assert.ok(left.to.y > body.top && left.from.y > left.to.y);
  assert.ok(Math.abs(left.from.x - right.from.x) > 0.4);
  assert.equal(left.from.z, right.from.z);

  // Out of reach it turns the guide's red; with motion on it bobs.
  assert.equal(
    aimTargetMarkDraws(aim({ status: 'outOfRange' }), body, camera, 0, true)[0].ink.color,
    '#ff727b',
  );
  const tip = (seconds) => aimTargetMarkDraws(aim(), body, camera, seconds, false)[1].to.y;
  assert.notEqual(tip(0.1), tip(0.4));
  const still = (seconds) => aimTargetMarkDraws(aim(), body, camera, seconds, true)[1].to.y;
  assert.equal(still(0.1), still(0.4));
});
