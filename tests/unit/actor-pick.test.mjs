import assert from 'node:assert/strict';
import test from 'node:test';
import { pickActor, rayActorBoxDistance } from '@run-and-raid/engine-core/runtime/pick.ts';
import { perspectiveViewport } from '@run-and-raid/engine-core/runtime/viewport.ts';

const box = { foot: 0, head: 2, halfWidth: 0.3, halfDepth: 1.5 };

test('a ray enters an actor box turned by its yaw', () => {
  const ray = { origin: { x: -5, y: 1, z: 1.2 }, direction: { x: 1, y: 0, z: 0 } };
  // Square to the road the long side runs along z: the ray at z = 1.2 enters it.
  assert.ok(Math.abs(rayActorBoxDistance(ray, { x: 0, y: 0, z: 0 }, 0, box) - 4.7) < 1e-9);
  // Turned a quarter, the box is long along x and thin along z: the same ray misses.
  assert.equal(rayActorBoxDistance(ray, { x: 0, y: 0, z: 0 }, Math.PI / 2, box), undefined);
  const along = { origin: { x: -5, y: 1, z: 0.1 }, direction: { x: 1, y: 0, z: 0 } };
  assert.ok(
    Math.abs(rayActorBoxDistance(along, { x: 0, y: 0, z: 0 }, Math.PI / 2, box) - 3.5) < 1e-9,
  );
  // Over its head the ray misses.
  const high = { origin: { x: -5, y: 3, z: 0 }, direction: { x: 1, y: 0, z: 0 } };
  assert.equal(rayActorBoxDistance(high, { x: 0, y: 0, z: 0 }, 0, box), undefined);
});

test('the body the cursor is on wins over a nearer one on screen, if it may be picked', () => {
  const pose = { eye: { x: 0, y: 4, z: -10 }, look: { x: 0, y: 1, z: 0 } };
  const rect = { left: 0, top: 0, width: 800, height: 400 };
  const viewport = perspectiveViewport(
    () => pose,
    { fov: 0.9, near: 0.1, far: 200 },
    () => rect,
  );
  const front = { target: 'front', position: { x: 0, y: 0, z: 0 }, yaw: 0, box };
  const beside = { target: 'beside', position: { x: 1.2, y: 0, z: 0 }, yaw: 0, box };
  const cursor = viewport.projectToScreen({ x: 0, y: 1, z: 0 });
  const picked = pickActor(viewport, rect, cursor, 40, [beside, front], () => true);
  assert.equal(picked.target, 'front');
  assert.ok(picked.along > 0);
  // When the body under the cursor may not be picked, the nearest one that may is.
  const other = pickActor(viewport, rect, cursor, 400, [beside, front], (t) => t === 'beside');
  assert.equal(other.target, 'beside');
  // A body behind the ground the ray meets first is not hit.
  const hidden = pickActor(viewport, rect, cursor, 0, [front], () => true, 1);
  assert.equal(hidden.along, undefined);
});
