import assert from 'node:assert/strict';
import test from 'node:test';
import { shippedMapDocuments } from '#content/terrain/field-maps.ts';
import { draftDocument, newMapDraft } from '#content/terrain/map-draft.ts';
import { readMapDocument, writeMapDocument } from '#game/terrain/map-document-io.ts';
import { mapRuntime } from '#game/terrain/map-runtime.ts';
import {
  loadMapSectors,
  mergeMapSectors,
  readMapSector,
  readMapSectorManifest,
  sectorsNear,
  splitMapDocument,
} from '#game/terrain/map-sectors.ts';

const village = shippedMapDocuments.village;
const reread = (read, value) => {
  const result = read(writeMapDocument(value));
  assert.ok(result.ok, result.error);
  return result.value;
};
const touches = (rect, point, radius) => {
  const dx = Math.max(rect.minX - point.x, 0, point.x - rect.maxX);
  const dz = Math.max(rect.minZ - point.z, 0, point.z - rect.maxZ);
  return dx * dx + dz * dz <= radius * radius;
};

test('a map splits into grid sectors and merges back to the same document', () => {
  const { manifest, sectors } = splitMapDocument(village, 20);
  // 80 m square in 20 m squares: at most sixteen files, none empty.
  assert.ok(sectors.length > 4 && sectors.length <= 16);
  assert.ok(sectors.every((s) => s.ground.length + s.placements.length + s.bodies.length > 0));
  assert.deepEqual(
    manifest.sectors.map((s) => s.id),
    sectors.map((s) => s.id),
  );
  assert.equal(manifest.sectors[0].uri, `medieval-village.${sectors[0].id}.json`);
  assert.deepEqual(manifest.shared.rules.ground, []);
  assert.deepEqual(manifest.shared.visual.placements, []);
  for (const entry of manifest.sectors) {
    assert.ok(entry.bounds.maxX - entry.bounds.minX <= 20);
    assert.ok(entry.bounds.minX >= -40 && entry.bounds.maxZ <= 40);
  }
  // Through files and back.
  const readManifest = reread(readMapSectorManifest, manifest);
  const readSectors = sectors.map((sector) => reread(readMapSector, sector));
  const merged = mergeMapSectors(readManifest, [...readSectors].reverse());
  assert.ok(merged.ok, merged.error);
  assert.deepEqual(merged.value, village);
  // Each placement shown with a body travels with it.
  for (const sector of sectors) {
    const bodies = new Set(sector.bodies.map((b) => b.id));
    for (const p of sector.placements) if (p.body) assert.ok(bodies.has(p.body), p.id);
  }
});

test('a host loads only the sectors that reach near a point', async () => {
  const { manifest, sectors } = splitMapDocument(village, 20);
  const files = new Map(sectors.map((s) => [manifest.sectors.find((e) => e.id === s.id).uri, s]));
  const fetched = [];
  const spawn = village.rules.spawns[0].position;
  const near = { x: spawn.x, z: spawn.z, radius: 12 };
  const loaded = await loadMapSectors(
    manifest,
    async (entry) => {
      fetched.push(entry.id);
      return JSON.parse(writeMapDocument(files.get(entry.uri)));
    },
    near,
  );
  assert.ok(loaded.ok, loaded.error);
  assert.ok(fetched.length < sectors.length, 'not every sector');
  assert.deepEqual(
    fetched,
    sectorsNear(manifest, near, near.radius).map((e) => e.id),
  );
  const doc = loaded.value;
  // Everything that reaches the circle is there, layered in its order in the whole map.
  const key = (value) => JSON.stringify(value);
  const ground = doc.rules.ground.map(key);
  for (const shape of village.rules.ground) {
    const rect = {
      minX: shape.x - shape.halfX,
      maxX: shape.x + shape.halfX,
      minZ: shape.z - shape.halfZ,
      maxZ: shape.z + shape.halfZ,
    };
    if (touches(rect, near, near.radius)) assert.ok(ground.includes(key(shape)));
  }
  const order = ground.map((shape) => village.rules.ground.map(key).indexOf(shape));
  assert.ok(order.every((index) => index >= 0));
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
  );
  const ids = village.visual.placements.map((p) => p.id);
  const placements = doc.visual.placements.map((p) => ids.indexOf(p.id));
  assert.deepEqual(
    placements,
    [...placements].sort((a, b) => a - b),
  );
  assert.ok(doc.visual.placements.length < village.visual.placements.length);
  // The part plays: its own ground, with the map's extent and spawn.
  const runtime = mapRuntime(doc);
  assert.deepEqual(runtime.terrain.spawn, { x: spawn.x, z: spawn.z });
  assert.equal(runtime.terrain.sizeX, 80);
  // Every sector, and the whole map again.
  const all = await loadMapSectors(manifest, (entry) => files.get(entry.uri));
  assert.deepEqual(all.value, village);
});

test('a shape that crosses into a neighbour is found from the neighbour too', () => {
  const doc = {
    ...village,
    rules: {
      ...village.rules,
      ground: [{ kind: 'platform', x: -35, z: -35, halfX: 30, halfZ: 2, top: 1 }],
      bodies: [],
      structures: [],
    },
    visual: { ...village.visual, placements: [] },
  };
  const { manifest } = splitMapDocument(doc, 20);
  assert.deepEqual(
    manifest.sectors.map((s) => s.id),
    ['x0z0'],
  );
  // Its owner is the south-west square; its far end reaches 55 m east of there.
  assert.deepEqual(manifest.sectors[0].bounds, { minX: -40, maxX: -20, minZ: -40, maxZ: -20 });
  assert.equal(sectorsNear(manifest, { x: -6, z: -35 }, 1).length, 1);
  assert.equal(sectorsNear(manifest, { x: 10, z: 10 }, 5).length, 0);
});

test('structures whose bodies were not loaded are left out of a part', () => {
  const pieces = [
    ...newMapDraft(),
    { id: 'west-gate', asset: 'wall-gate', x: -10, z: 10, scale: 1 },
    { id: 'east-gate', asset: 'wall-gate', x: 10, z: 10, scale: 1 },
  ];
  const events = ['west-gate', 'east-gate'].map((object) => ({
    id: object,
    when: { kind: 'destroyed', object },
    action: { kind: 'score', points: 1 },
  }));
  const doc = draftDocument(pieces, { target: 2, limit: 0, events });
  assert.ok(readMapDocument(doc).ok);
  const { manifest, sectors } = splitMapDocument(doc, 14);
  const east = sectors.filter((s) => s.bodies.some((b) => b.id === 'east-gate'));
  const part = mergeMapSectors(manifest, east);
  assert.ok(part.ok, part.error);
  assert.deepEqual(
    part.value.rules.structures.map((s) => s.id),
    ['east-gate'],
  );
  assert.deepEqual(
    mapRuntime(part.value).battle.structures.map((s) => s.id),
    ['east-gate'],
  );
});

test('sector files that do not belong are refused', () => {
  const { manifest, sectors } = splitMapDocument(village, 40);
  const [first] = sectors;
  assert.match(mergeMapSectors(manifest, [first, first]).error, /is loaded twice/);
  assert.match(
    mergeMapSectors(manifest, [{ ...first, map: 'other' }]).error,
    /belongs to map other/,
  );
  assert.match(mergeMapSectors(manifest, [{ ...first, id: 'x9z9' }]).error, /not in the manifest/);
  const short = JSON.parse(writeMapDocument(first));
  short.order.ground = [];
  if (first.ground.length) assert.match(readMapSector(short).error, /^\$\.order\.ground/);
  assert.match(readMapSector({ ...short, format: 'run-and-raid.map' }).error, /^\$\.format/);
  const crowded = JSON.parse(writeMapDocument(manifest));
  crowded.shared.rules.ground = [village.rules.ground[0]];
  assert.match(
    readMapSectorManifest(crowded).error,
    /^\$\.shared\.rules\.ground: belongs in the sectors/,
  );
  assert.throws(() => splitMapDocument(village, 0), RangeError);
  // One square larger than the map holds it all.
  const whole = splitMapDocument(village, 500);
  assert.equal(whole.sectors.length, 1);
  assert.deepEqual(mergeMapSectors(whole.manifest, whole.sectors).value, village);
});
