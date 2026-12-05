import assert from 'node:assert/strict';
import test from 'node:test';
import { provingGround } from '#content/terrain/proving-ground.ts';
import { terrainStatics } from '#presentation/terrain/terrain-statics.ts';

const statics = terrainStatics(provingGround);
const group = (kind) => statics.find(({ id }) => id === `terrain:proving-ground:${kind}`);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} differs from ${b}`);

test('the proving ground batches boxes by shape and hazard effect', () => {
  assert.equal(statics.length, 5);
  for (const [kind, count] of Object.entries({ platform: 6, wall: 3, ramp: 20, pit: 1, mire: 1 })) {
    const batch = group(kind);
    assert.equal(batch.kind, 'instances');
    assert.equal(batch.mesh, 'box');
    assert.equal(batch.items.length, count);
  }
  assert.notEqual(group('platform').color, group('wall').color);
  assert.notEqual(group('pit').color, group('mire').color);
});

test('platforms and walls stand on the base and hazards cover their footprint', () => {
  for (const kind of ['platform', 'wall', 'pit', 'mire']) {
    const shapes = provingGround.shapes.filter((s) => (s.effect ?? s.kind) === kind);
    for (const [i, shape] of shapes.entries()) {
      const height = shape.top ?? 0.02;
      const item = group(kind).items[i];
      assert.deepEqual(item.position, { x: shape.x, y: height / 2, z: shape.z });
      assert.deepEqual(item.size, { x: shape.halfX, y: height / 2, z: shape.halfZ });
      assert.equal(item.yaw, 0);
    }
  }
});

test('ramp treads cover the slope and meet its height at each midpoint', () => {
  const ramp = provingGround.shapes.find((shape) => shape.kind === 'ramp');
  const steps = group('ramp').items;
  const length = 2 * ramp.halfZ;
  const stride = length / steps.length;
  assert.ok(stride <= provingGround.cell);
  for (const [i, step] of steps.entries()) {
    const distance = (i + 0.5) * stride;
    close(step.position.z, ramp.z - ramp.halfZ + distance);
    close(step.size.z, stride / 2);
    assert.equal(step.position.x, ramp.x);
    assert.equal(step.size.x, ramp.halfX);
    close(step.position.y - step.size.y, provingGround.base);
    close(step.position.y + step.size.y, ramp.from + ((ramp.to - ramp.from) * distance) / length);
  }
});

test('a descending X ramp divides a partial cell evenly and keeps a flat tip visible', () => {
  const shape = { kind: 'ramp', axis: 'x', halfX: 0.7, halfZ: 1, x: 4, z: 2, from: 5, to: 2 };
  const spec = { ...provingGround, base: 2, shapes: [shape] };
  const [batch] = terrainStatics(spec);
  assert.equal(batch.items.length, 3);
  for (const [i, step] of batch.items.entries()) {
    close(step.position.x, 3.3 + ((i + 0.5) * 1.4) / 3);
    close(step.size.x, 0.7 / 3);
    close(step.position.y - step.size.y, 2);
    close(step.position.y + step.size.y, 4.5 - i);
  }
  const flat = terrainStatics({ ...spec, shapes: [{ ...shape, from: 2 }] })[0].items[0];
  close(flat.position.y + flat.size.y, 2);
  close(flat.size.y, 0.01);
});

test('maps have distinct ids, stable batches and optional colour overrides', () => {
  assert.deepEqual(terrainStatics(provingGround), statics);
  const other = terrainStatics({ ...provingGround, id: 'other' }, { mire: '#884422' });
  for (const [i, batch] of statics.entries()) {
    assert.deepEqual(other[i], {
      ...batch,
      id: batch.id.replace('proving-ground', 'other'),
      color: batch === group('mire') ? '#884422' : batch.color,
    });
  }
  assert.deepEqual(terrainStatics({ ...provingGround, shapes: [] }), []);
});
