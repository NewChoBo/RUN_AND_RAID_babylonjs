import assert from 'node:assert/strict';
import test from 'node:test';
import { effectDraws, effectLength, effectSpecs } from '@run-and-raid/fx/play.ts';

const file = (name) => ({ format: 'effekseer', url: `./fx/${name}`, asset: `fx/${name}` });
const catalog = {
  elements: [
    { id: 'hit/spark', kind: 'hit', length: 30, files: [file('spark.efkefc')], source: 'test' },
    { id: 'area/ring', kind: 'area', length: 60, files: [file('ring.efkefc')], source: 'test' },
  ],
  recipes: [
    {
      id: 'hit/blast',
      parts: [
        { element: 'area/ring', tint: { color: '#ff8000', opacity: 0.5 } },
        { element: 'hit/spark', offset: { x: 0, y: 0, z: 1 }, delay: 10, scale: 2 },
      ],
    },
  ],
};
const playing = {
  effect: 'hit/blast',
  instance: 'event-7',
  frame: 15,
  position: { x: 1, y: 0, z: 2 },
  yaw: Math.PI / 2,
  scale: 0.5,
  tint: { color: '#ffffff', opacity: 0.8 },
  fallback: [[{ kind: 'ring', center: { x: 0, y: 0, z: 0 }, radius: 1, thickness: 0.1 }]],
};

test('an element plays alone for its length, then draws nothing', () => {
  const at = (frame) => effectDraws(catalog, { ...playing, effect: 'hit/spark', frame });
  assert.equal(at(-1).length, 0);
  assert.equal(at(0).length, 1);
  assert.equal(at(30).length, 1);
  assert.equal(at(30.5).length, 0);
  const [draw] = at(12.5);
  assert.equal(draw.kind, 'effect');
  assert.equal(draw.effect, 'hit/spark');
  assert.equal(draw.frame, 12.5);
  assert.deepEqual(draw.position, playing.position);
  assert.equal(draw.scale, 0.5);
});

test('a recipe places, delays, scales and tints each part against the playing', () => {
  const [ring, spark] = effectDraws(catalog, playing);
  assert.equal(ring.effect, 'area/ring');
  assert.equal(ring.frame, 15);
  assert.deepEqual(ring.tint, { color: '#ff8000', opacity: 0.4 });
  assert.equal(ring.fallback, playing.fallback[0]);
  assert.equal(spark.effect, 'hit/spark');
  assert.equal(spark.frame, 5);
  assert.equal(ring.scale, 0.5);
  // Twice the playing's half: the file's own size, so the draw leaves scale out.
  assert.equal(spark.scale, undefined);
  assert.deepEqual(spark.tint, playing.tint);
  assert.deepEqual(spark.fallback, []);
  // A quarter turn carries the part's 1 m forward to +X, halved by the playing's scale.
  assert.ok(Math.abs(spark.position.x - 1.5) < 1e-6);
  assert.ok(Math.abs(spark.position.z - 2) < 1e-6);
  assert.notEqual(ring.instance, spark.instance);
  // Before its delay a part draws nothing; after the longest part the recipe has ended.
  assert.deepEqual(
    effectDraws(catalog, { ...playing, frame: 5 }).map(({ effect }) => effect),
    ['area/ring'],
  );
  assert.equal(effectLength(catalog, 'hit/blast'), 60);
  assert.equal(effectDraws(catalog, { ...playing, frame: 61 }).length, 0);
});

test('seeds repeat for the same playing and differ by instance, variant and part', () => {
  const seeds = (patch) => effectDraws(catalog, { ...playing, ...patch }).map(({ seed }) => seed);
  const base = seeds({});
  assert.deepEqual(seeds({ frame: 20 }), base);
  assert.notEqual(base[0], base[1]);
  assert.notDeepEqual(seeds({ instance: 'event-8' }), base);
  assert.notDeepEqual(seeds({ variant: 1 }), base);
  for (const seed of base) assert.ok(Number.isInteger(seed) && seed >= 0 && seed <= 0x7fffffff);
});

test('an unknown id draws nothing and loads nothing', () => {
  assert.deepEqual(effectDraws(catalog, { ...playing, effect: 'hit/none' }), []);
  assert.deepEqual(effectSpecs(catalog, 'hit/none'), []);
  assert.equal(effectLength(catalog, 'hit/none'), 0);
});

test('a recipe loads each of its elements once', () => {
  assert.deepEqual(
    effectSpecs(catalog, 'hit/blast').map(({ id }) => id),
    ['area/ring', 'hit/spark'],
  );
  assert.deepEqual(effectSpecs(catalog, 'hit/spark'), [
    { id: 'hit/spark', files: [file('spark.efkefc')] },
  ]);
});
