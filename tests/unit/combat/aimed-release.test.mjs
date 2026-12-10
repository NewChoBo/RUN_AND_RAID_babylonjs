import assert from 'node:assert/strict';
import test from 'node:test';
import { aimFromRelease } from '../../../src/game/combat/projectiles/projectile-contact.ts';
import { HeroPractice } from '../../../src/game/session/hero-practice.ts';

const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };

/** How far the first live shot's path passes beside `point`, positive to its left. */
function besides(shot, point) {
  return shot.dx * (point.z - shot.z) - shot.dz * (point.x - shot.x);
}

test('a basic shot released after its wind-up still flies at the point aimed at', () => {
  for (const sideways of [1, -1]) {
    const practice = new HeroPractice('longshot', 'practice', 1, undefined, 'direct');
    for (const other of practice.match.combatants.slice(1))
      Object.assign(other, { x: 200, z: 200 });
    const move = { x: sideways, z: 0 };
    for (let i = 0; i < 10; i++) practice.step({ ...idle, move, facing: 0 });
    const from = practice.position;
    const at = { x: from.x, y: practice.height + 1, z: from.z + 15 };
    practice.step({ ...idle, move, facing: 0, directBasic: { facing: 0, slope: 0, at } });
    let shot;
    for (let i = 0; i < 10 && !shot; i++) {
      practice.step({ ...idle, move, facing: 0 });
      shot = practice.match.basicProjectiles.find((s) => s.caster === 0);
    }
    assert.ok(shot, 'the wind-up releases an arrow');
    assert.ok(Math.hypot(shot.x - from.x, shot.z - from.z) > 0.5, 'the archer moved meanwhile');
    assert.ok(Math.abs(besides(shot, at)) < 0.05);
  }
});

test('a release keeps its bearing when the aimed point is close, behind, or absent', () => {
  const ahead = { dx: 0, dz: 1, slope: 0 };
  const from = { x: 1, z: 0 };
  assert.deepEqual(aimFromRelease(ahead, from, 1), ahead);
  const near = { ...ahead, at: { x: 0, y: 1, z: 1.5 } };
  assert.equal(aimFromRelease(near, from, 1), near);
  const behind = { ...ahead, at: { x: 0, y: 1, z: -5 } };
  assert.equal(aimFromRelease(behind, from, 1), behind);
  const far = aimFromRelease({ ...ahead, at: { x: 0, y: 2, z: 10 } }, from, 1);
  assert.ok(far.dx < 0 && Math.abs(Math.hypot(far.dx, far.dz) - 1) < 1e-12);
  assert.ok(Math.abs(far.slope - 1 / Math.hypot(1, 10)) < 1e-12);
});
