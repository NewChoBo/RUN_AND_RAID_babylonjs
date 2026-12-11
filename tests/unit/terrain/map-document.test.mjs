import assert from 'node:assert/strict';
import test from 'node:test';
import { fieldMaps, shippedMapDocuments } from '#content/terrain/field-maps.ts';
import { fieldMapDocument, fieldMapFromDocument } from '#content/terrain/field-map-document.ts';
import { draftDocument, draftFieldMap, newMapDraft } from '#content/terrain/map-draft.ts';
import {
  editorMapDocument,
  editorMapFromDocument,
  newEditorMap,
  readLibrary,
} from '#content/terrain/map-project.ts';
import { medievalVillage, villageProps } from '#content/terrain/medieval-village.ts';
import { propYaw } from '#content/terrain/medieval-props.ts';
import { provingGround } from '#content/terrain/proving-ground.ts';
import { buildTerrain } from '#game/terrain/build-terrain.ts';
import { readMapDocument, writeMapDocument } from '#game/terrain/map-document-io.ts';
import { mapRuntime } from '#game/terrain/map-runtime.ts';

/** What a renderer draws of a prop. The prop's own colliders live in the rule layer. */
const shown = (prop) => ({
  model: prop.model,
  x: prop.x,
  z: prop.z,
  scale: prop.scale,
  yaw: propYaw(prop),
  y: prop.y,
});
const reread = (doc) => {
  const read = readMapDocument(writeMapDocument(doc));
  assert.ok(read.ok, read.error);
  return read.value;
};
const clone = (value) => JSON.parse(JSON.stringify(value));

test('the shipped maps play from their documents exactly as they were defined', () => {
  assert.deepEqual(fieldMaps.village.spec, medievalVillage);
  assert.deepEqual(fieldMaps.proving.spec, provingGround);
  assert.deepEqual(fieldMaps.village.props.map(shown), villageProps.map(shown));
  assert.deepEqual(fieldMaps.proving.props, []);
  assert.deepEqual(fieldMaps.village.look, {
    platform: '#7d7466',
    ramp: '#8a7a62',
    wall: '#5d574d',
  });
  assert.equal('look' in fieldMaps.proving, false, 'the proving ground keeps its plain boxes');
  assert.equal(fieldMaps.village.battle, undefined);
  // The same baked ground, base for base.
  assert.deepEqual(
    buildTerrain(fieldMaps.village.spec).placed,
    buildTerrain(medievalVillage).placed,
  );
});

test('a document survives JSON and plays the same after it', () => {
  for (const doc of Object.values(shippedMapDocuments)) {
    const back = reread(doc);
    assert.deepEqual(back, doc);
    assert.deepEqual(mapRuntime(back), mapRuntime(doc));
  }
  const village = shippedMapDocuments.village;
  assert.equal(village.format, 'run-and-raid.map');
  assert.equal(village.version, 2);
  assert.deepEqual(village.space.axes, { right: '+x', up: '+y', forward: '+z' });
  assert.deepEqual(village.space.bounds, { minX: -40, maxX: 40, minZ: -40, maxZ: 40 });
  // Every model is one GLB asset; a placement names it and, when it takes up room, its body.
  const assets = new Set(village.visual.assets.map((asset) => asset.id));
  assert.ok(village.visual.placements.every((p) => assets.has(p.asset)));
  assert.ok(village.visual.assets.every((asset) => asset.uri.endsWith('.glb')));
  const flag = village.visual.placements.find((p) => p.asset === 'medieval/flag');
  assert.equal(flag.body, undefined, 'a flag takes up no room');
  const castle = village.visual.placements.find((p) => p.asset === 'medieval/castle');
  // The castle takes up the boxes baked from its mesh, named once as a collider set.
  const body = village.rules.bodies.find((b) => b.id === castle.body);
  assert.deepEqual(body.colliders, { set: 'medieval/castle', scale: castle.scale });
  const set = village.rules.colliders.find((s) => s.id === 'medieval/castle');
  assert.ok(set.rows.length > 1);
  assert.equal(
    new Set(village.rules.colliders.map((s) => s.id)).size,
    village.rules.colliders.length,
  );
});

test('the reader names the first bad value by its path', () => {
  const doc = clone(shippedMapDocuments.proving);
  const bad = (edit, message) => {
    const copy = clone(doc);
    edit(copy);
    const read = readMapDocument(copy);
    assert.equal(read.ok, false);
    assert.match(read.error, message);
  };
  assert.deepEqual(readMapDocument('{').ok, false);
  bad((d) => (d.format = 'gltf'), /^\$\.format: must be "run-and-raid.map"/);
  bad((d) => (d.version = 3), /^\$\.version: 3 is newer than this reader \(2\)/);
  bad((d) => (d.version = 0), /^\$\.version: must be 1 to 2/);
  // A version 1 document reads as it is.
  assert.ok(readMapDocument({ ...clone(doc), version: 1 }).ok);
  bad((d) => (d.space.axes.up = '+z'), /^\$\.space\.axes\.up: must be one of \+y/);
  bad((d) => (d.space.cell = 0), /^\$\.space\.cell: must be more than 0/);
  bad(
    (d) => (d.rules.ground[3].halfX = 'wide'),
    /^\$\.rules\.ground\[3\]\.halfX: must be a number/,
  );
  bad((d) => (d.rules.ground[0].kind = 'cliff'), /^\$\.rules\.ground\[0\]\.kind: must be one of/);
  bad((d) => (d.rules.spawns = []), /^\$\.rules\.spawns: must name where the player starts/);
  bad(
    (d) => (d.rules.spawns[0].position.y = 2),
    /spawns\[0\]\.position\.y: must be 0 on the ground/,
  );
  bad(
    (d) =>
      (d.rules.scenario.events = [{ id: 'a', when: { kind: 'later' }, action: { kind: 'win' } }]),
    /scenario\.events\[0\]\.when\.kind/,
  );
  bad(
    (d) =>
      (d.visual.placements = [
        { id: 'p', asset: 'missing', position: { x: 0, y: 0, z: 0 }, yaw: 0, scale: 1 },
      ]),
    /^\$\.visual\.placements\[0\]\.asset: names no asset "missing"/,
  );
  bad((d) => {
    d.visual.assets = [{ id: 'a', uri: 'a.glb' }];
    d.visual.placements = [
      { id: 'p', asset: 'a', position: { x: 0, y: 0, z: 0 }, yaw: 0, scale: 1, body: 'b' },
    ];
  }, /^\$\.visual\.placements\[0\]\.body: names no body "b"/);
  bad(
    (d) =>
      (d.rules.regions = [1, 2].map(() => ({
        id: 'r',
        area: { kind: 'circle', x: 0, z: 0, radius: 1 },
      }))),
    /^\$\.rules\.regions\[1\]\.id: repeats "r"/,
  );
  // Fields the reader does not know are left behind.
  const extra = clone(doc);
  extra.meta.editorState = { zoom: 2 };
  const read = readMapDocument(extra);
  assert.ok(read.ok);
  assert.equal('editorState' in read.value.meta, false);
});

test('the writer refuses numbers JSON cannot hold', () => {
  const doc = clone(shippedMapDocuments.proving);
  doc.space.base = Number.NaN;
  assert.throws(() => writeMapDocument(doc), RangeError);
});

test('the runtime lays each placement with its body, then bodies nothing shows', () => {
  const doc = clone(shippedMapDocuments.proving);
  doc.visual.assets = [{ id: 'medieval/crate', uri: 'crate.glb' }];
  const box = { kind: 'platform', x: 0, z: 0, halfX: 1, halfZ: 1, height: 1 };
  doc.visual.placements = [
    {
      id: 'crate',
      asset: 'medieval/crate',
      position: { x: 2, y: 0, z: 3 },
      ground: true,
      yaw: Math.PI / 2,
      scale: 6,
      body: 'crate-body',
    },
    {
      id: 'floating',
      asset: 'medieval/crate',
      position: { x: -2, y: 1.5, z: 3 },
      yaw: 0.3,
      scale: 6,
    },
  ];
  doc.rules.bodies = [
    { id: 'fence', position: { x: 9, y: 0, z: 9 }, ground: true, turns: 2, boxes: [box] },
    { id: 'crate-body', position: { x: 2, y: 0, z: 3 }, ground: true, turns: 1, boxes: [box] },
  ];
  doc.rules.structures = [
    { id: 'gate', body: 'fence', team: 1, x: 9, z: 9, halfX: 1, halfZ: 1, height: 1 },
  ];
  doc.rules.scenario = {
    target: 0,
    limit: 0,
    events: [{ id: 'e', when: { kind: 'destroyed', object: 'gate' }, action: { kind: 'win' } }],
  };
  const read = readMapDocument(doc);
  assert.ok(read.ok, read.error);
  const runtime = mapRuntime(read.value);
  assert.deepEqual(runtime.terrain.placements, [
    { x: 2, z: 3, turns: 1, colliders: [box] },
    { x: -2, z: 3, y: 1.5, colliders: [] },
    { x: 9, z: 9, turns: 2, colliders: [box] },
  ]);
  assert.deepEqual(runtime.battle, {
    elimination: false,
    structures: [{ id: 'gate', placement: 2, team: 1, x: 9, z: 9, halfX: 1, halfZ: 1, height: 1 }],
  });
  const field = fieldMapFromDocument(read.value);
  assert.ok(field.ok);
  assert.deepEqual(field.value.map.props, [
    { model: 'crate', x: 2, z: 3, scale: 6, turns: 1 },
    { model: 'crate', x: -2, z: 3, scale: 6, yaw: 0.3, y: 1.5 },
  ]);
  // Another tool's GLB plays from the address the document lists. A medieval model the game does
  // not have, an address that is no glTF model, and ground off the origin do not play.
  const other = clone(read.value);
  other.visual.assets.push({ id: 'blender/rock', uri: 'rock.glb', shadows: 'receive' });
  other.visual.placements[1].asset = 'blender/rock';
  const rock = fieldMapFromDocument(other);
  assert.ok(rock.ok, rock.error);
  assert.deepEqual(rock.value.map.props[1], {
    asset: { id: 'blender/rock', uri: 'rock.glb', shadows: 'receive' },
    x: -2,
    z: 3,
    scale: 6,
    yaw: 0.3,
    y: 1.5,
  });
  const unknown = clone(other);
  unknown.visual.assets.at(-1).id = 'medieval/dragon';
  unknown.visual.placements[1].asset = 'medieval/dragon';
  assert.match(
    fieldMapFromDocument(unknown).error,
    /medieval\/dragon is not a model this game has/,
  );
  const script = clone(other);
  script.visual.assets.at(-1).uri = 'javascript:alert(1)';
  assert.match(fieldMapFromDocument(script).error, /is not a glTF model's address/);
  const shifted = clone(read.value);
  shifted.space.bounds = { minX: 0, maxX: 60, minZ: -30, maxZ: 30 };
  assert.match(fieldMapFromDocument(shifted).error, /centred on the origin/);
});

test('an editor map plays from its document and comes back into the editor', () => {
  const blocks = newMapDraft();
  const map = {
    ...newEditorMap('gate-map', 'Gate'),
    view: 'third',
    pieces: [
      ...blocks,
      { id: 'gate', asset: 'wall-gate', x: 0, z: 8, scale: 1, side: 'attack' },
      { id: 'barrel', asset: 'barrel', x: 4, z: -2, scale: 2 },
    ],
    scenario: {
      target: 0,
      limit: 120,
      events: [{ id: 'won', when: { kind: 'destroyed', object: 'gate' }, action: { kind: 'win' } }],
    },
  };
  const doc = reread(editorMapDocument(map));
  assert.deepEqual(doc.meta, {
    id: 'gate-map',
    name: 'Gate',
    view: 'third',
    generator: 'run-and-raid map editor',
  });
  assert.deepEqual(
    doc.rules.structures.map((s) => [s.id, s.body, s.team]),
    [['gate', 'gate', 1]],
  );
  // The playable field is the one the draft always made.
  const field = draftFieldMap(map.pieces, map.scenario);
  assert.deepEqual(fieldMapFromDocument(doc).value.map.spec, { ...field.spec, id: 'gate-map' });
  assert.equal(field.battle.structures[0].placement, 0);
  const back = editorMapFromDocument(doc);
  assert.ok(back.ok, back.error);
  // Blocks of the same shape are one block to the editor; the ground they lay is the same.
  const { pieces, ...rest } = back.value;
  const { pieces: before, ...kept } = map;
  assert.deepEqual(rest, kept);
  assert.deepEqual(pieces.slice(blocks.length), before.slice(blocks.length));
  assert.deepEqual(
    draftFieldMap(pieces, map.scenario).spec,
    draftFieldMap(before, map.scenario).spec,
  );
  // The village is no courtyard: the editor does not open it.
  assert.match(editorMapFromDocument(shippedMapDocuments.village).error, /courtyard size/);
  // An exported draft is the same document the playtest reads.
  assert.deepEqual(draftDocument(map.pieces, map.scenario, doc.meta), editorMapDocument(map));
});

test('the editor library of version 2 still reads', () => {
  const library = { version: 2, active: 'a', maps: [newEditorMap('a', 'A', newMapDraft())] };
  assert.deepEqual(readLibrary(JSON.stringify(library)), library);
});

test('a field map with bodies nothing shows keeps them, in place', () => {
  const extra = {
    x: 5,
    z: 5,
    colliders: [{ kind: 'wall', x: 0, z: 0, halfX: 1, halfZ: 1, height: 2 }],
  };
  const map = { spec: { ...provingGround, placements: [extra] }, props: [] };
  const doc = reread(fieldMapDocument(map, { meta: { id: provingGround.id, name: 'p' } }));
  assert.deepEqual(fieldMapFromDocument(doc).value.map.spec, map.spec);
});
