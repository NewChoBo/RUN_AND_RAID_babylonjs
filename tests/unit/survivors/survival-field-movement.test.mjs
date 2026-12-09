import assert from 'node:assert/strict';
import test from 'node:test';
import { moveOnField, OPEN_FIELD_SIZE, FIELD_TICK_RATE } from '#game/session/field-movement.ts';

test('survival movement preserves speed along a diagonal and stops without input', () => {
  function travel(input) {
    let point = { x: 0, z: 0 };
    for (let tick = 0; tick < FIELD_TICK_RATE; tick++) point = moveOnField(point, input);
    assert.deepEqual(moveOnField(point, { x: 0, z: 0 }), point);
    return Math.hypot(point.x, point.z);
  }
  assert.ok(Math.abs(travel({ x: 1, z: 0 }) - 7) < 1e-9);
  assert.ok(Math.abs(travel({ x: 1, z: 1 }) - 7) < 1e-9);
});

test('each survival border stops outward movement while allowing movement along it', () => {
  const edge = OPEN_FIELD_SIZE / 2 - 1;
  for (const sign of [-1, 1]) {
    const alongZ = moveOnField({ x: sign * edge, z: 0 }, { x: sign, z: 1 });
    const alongX = moveOnField({ x: 0, z: sign * edge }, { x: 1, z: sign });
    assert.equal(alongZ.x, sign * edge);
    assert.equal(alongX.z, sign * edge);
    assert.ok(alongZ.z > 0 && alongX.x > 0);
  }
});
