import assert from 'node:assert/strict';
import test from 'node:test';
import { fieldMapFromDocument } from '#content/terrain/field-map-document.ts';
import { buildTerrain } from '#game/terrain/build-terrain.ts';
import { readMapDocument, writeMapDocument } from '#game/terrain/map-document-io.ts';
import { MapRegions } from '#game/terrain/map-regions.ts';

Object.defineProperty(globalThis, '__MODEL_VERSIONS__', { configurable: true, value: {} });
const { raidArenaModels } = await import('#presentation/raid/raid-arena-scenery.ts');
const { raidArenaMapDocument } = await import('#presentation/raid/raid-arena-map.ts');

const reread = (doc) => {
  const read = readMapDocument(writeMapDocument(doc));
  assert.ok(read.ok, read.error);
  return read.value;
};

test('the raid canyon exports to a document that reads, plays its parapets and lists its models', () => {
  const doc = reread(raidArenaMapDocument());
  assert.equal(doc.meta.id, 'raid-canyon');
  // Every model the course draws, at its bare address, with how it takes part in shadows and fog.
  const models = raidArenaModels();
  assert.deepEqual(
    doc.visual.assets.map(({ id }) => id),
    models.map(({ id }) => id),
  );
  for (const model of models) {
    const asset = doc.visual.assets.find(({ id }) => id === model.id);
    assert.equal(asset.name, model.asset);
    assert.ok(model.url.startsWith(asset.uri));
    assert.equal(asset.shadows, model.shadows);
    assert.equal(asset.keepOrigin, true);
    assert.equal(
      doc.visual.placements.filter((p) => p.asset === model.id).length,
      model.instances ?? 1,
    );
  }
  assert.equal(doc.visual.assets.find(({ id }) => id.endsWith('horizon')).fog, false);
  // As a still map: the road between parapets a runner cannot cross.
  const field = fieldMapFromDocument(doc);
  assert.ok(field.ok, field.error);
  assert.ok(field.value.map.props.every((prop) => prop.asset));
  const ground = buildTerrain(field.value.map.spec);
  const stop = ground.move({ x: 0, z: 0 }, 20, 0, 0, 0.52);
  assert.ok(stop.x > 6.5 && stop.x < 7.7, JSON.stringify(stop));
  assert.ok(new MapRegions(doc.rules.regions).contains('road', { x: 7, z: 30 }));
});
