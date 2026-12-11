import assert from 'node:assert/strict';
import test from 'node:test';
import { shippedMapDocuments } from '#content/terrain/field-maps.ts';
import { medievalVillage } from '#content/terrain/medieval-village.ts';
import { buildTerrain } from '#game/terrain/build-terrain.ts';
import { createFlowField } from '#game/terrain/flow-field.ts';
import { writeMapDocument } from '#game/terrain/map-document-io.ts';
import { MapSectorStream } from '#game/terrain/map-stream.ts';
import { splitMapDocument } from '#game/terrain/map-sectors.ts';

const whole = buildTerrain(medievalVillage);
const { manifest, sectors } = splitMapDocument(shippedMapDocuments.village, 20);
const files = new Map(sectors.map((s) => [s.id, writeMapDocument(s)]));

function stream(options = { radius: 6, keep: 4 }) {
  const reads = [];
  const streamed = new MapSectorStream(
    manifest,
    async (entry) => {
      reads.push(entry.id);
      return files.get(entry.id);
    },
    options,
  );
  return { streamed, reads };
}

const area = ({ minX, maxX, minZ, maxZ }) => (maxX - minX) * (maxZ - minZ);

/** The streamed ground answers as the whole map's does, wherever it was baked. */
function sameGround(ground, { minX, maxX, minZ, maxZ }) {
  for (let x = minX + 0.25; x < maxX; x += 0.7)
    for (let z = minZ + 0.25; z < maxZ; z += 0.7) {
      const where = `${x},${z}`;
      assert.equal(ground.groundAt(x, z), whole.groundAt(x, z), where);
      assert.equal(ground.supportAt(x, z, 0), whole.supportAt(x, z, 0), where);
      assert.equal(ground.standable(x, z, 0), whole.standable(x, z, 0), where);
      assert.equal(ground.hazardAt(x, z), whole.hazardAt(x, z), where);
    }
}

test('a stream bakes the sectors around a point only, and they play as the whole map', async () => {
  const { streamed, reads } = stream();
  const start = medievalVillage.spawn;
  const first = await streamed.update(start);
  assert.ok(first.ok, first.error);
  assert.deepEqual(first.value.removed, []);
  assert.deepEqual(first.value.added, streamed.active);
  // Not the whole 80 m map: a window of a few 20 m squares, from fewer files than the map has.
  const window = streamed.window;
  assert.ok(area(window) <= 40 * 40, JSON.stringify(window));
  assert.deepEqual(streamed.ground.bounds, window);
  assert.ok(reads.length < sectors.length, `${reads.length} of ${sectors.length} files`);
  assert.deepEqual(new Set(reads), new Set(streamed.loaded));
  sameGround(streamed.ground, window);
  // The placed boxes there are the whole map's too.
  const inWindow = (shape) =>
    shape.x + shape.halfX > window.minX &&
    shape.x - shape.halfX < window.maxX &&
    shape.z + shape.halfZ > window.minZ &&
    shape.z - shape.halfZ < window.maxZ;
  const key = (shape) => JSON.stringify(shape);
  assert.deepEqual(
    new Set(streamed.ground.shapes.filter(inWindow).map(key)),
    new Set(whole.shapes.filter(inWindow).map(key)),
  );
});

test('walking across the map streams sectors in and out and moves as on the whole map', async () => {
  const { streamed, reads } = stream();
  const ground = streamed.ground;
  // From the south-west meadow to the castle plateau's ramp, the way a body would walk.
  const goal = { x: 0, z: 18 };
  let here = { x: -30, z: -30 },
    feet = 0;
  let on = { ...here },
    onFeet = 0;
  const seen = new Set();
  let swaps = 0;
  for (let step = 0; step < 400 && Math.hypot(here.x - goal.x, here.z - goal.z) > 0.5; step++) {
    const change = await streamed.update(here);
    assert.ok(change.ok, change.error);
    if (change.value.added.length || change.value.removed.length) swaps++;
    for (const id of streamed.active) seen.add(id);
    const length = Math.hypot(goal.x - here.x, goal.z - here.z);
    const dx = ((goal.x - here.x) / length) * 0.3,
      dz = ((goal.z - here.z) / length) * 0.3;
    here = ground.move(here, dx, dz, feet, 0.5);
    feet = ground.supportAt(here.x, here.z, feet);
    on = whole.move(on, dx, dz, onFeet, 0.5);
    onFeet = whole.supportAt(on.x, on.z, onFeet);
    assert.deepEqual(here, on, `step ${step}`);
  }
  assert.ok(swaps > 2, `${swaps} swaps`);
  assert.ok(seen.size > streamed.active.length, 'sectors came and went');
  // What went out of reach was let go; each file was read once per time it came in.
  const wanted = new Set(streamed.loaded);
  assert.ok(wanted.size < sectors.length);
  assert.ok(reads.length >= seen.size);
});

test('a stream keeps sectors near a border and its ground serves a flow field', async () => {
  const { streamed, reads } = stream({ radius: 4, keep: 6 });
  await streamed.update({ x: -21, z: -10 });
  const active = streamed.active;
  const count = reads.length;
  // A step back and forth over the 20 m line keeps the same squares baked: nothing is read.
  for (const x of [-19, -21, -18.5, -21.5]) {
    const change = await streamed.update({ x, z: -10 });
    assert.ok(change.ok);
    assert.deepEqual(change.value, { added: [], removed: [] });
  }
  assert.deepEqual(streamed.active, active);
  assert.equal(reads.length, count);
  // A field over the streamed ground finds the way the whole map's field does, near the goal.
  const field = createFlowField(streamed.ground, { radius: 0.5 });
  const wide = createFlowField(whole, { radius: 0.5 });
  for (const f of [field, wide]) f.retarget({ x: -25, z: -12 });
  assert.ok(Number.isFinite(field.distanceAt(-22, -12)));
  assert.deepEqual(field.directionAt(-22, -12), wide.directionAt(-22, -12));
  assert.equal(field.distanceAt(-22, -12), wide.distanceAt(-22, -12));
  // A file that does not read is named, and the stream keeps what it had.
  const broken = new MapSectorStream(manifest, () => '{', { radius: 1 });
  const read = await broken.update({ x: 0, z: 0 });
  assert.equal(read.ok, false);
  assert.match(read.error, /is not JSON/);
  assert.throws(() => broken.ground.groundAt(0, 0), /not baked/);
});

test('a window bake covers only the window and refuses one beside the map', () => {
  const window = { minX: -10.2, maxX: 9.9, minZ: 0, maxZ: 20 };
  const part = buildTerrain(medievalVillage, undefined, undefined, window);
  // Widened to whole cells of the map's grid.
  assert.deepEqual(part.bounds, { minX: -10.5, maxX: 10, minZ: 0, maxZ: 20 });
  sameGround(part, part.bounds);
  assert.equal(part.standable(15, 10, 0), false, 'beyond the window nothing stands');
  assert.throws(
    () =>
      buildTerrain(medievalVillage, undefined, undefined, { minX: 50, maxX: 60, minZ: 0, maxZ: 1 }),
    /misses the map/,
  );
});
