import assert from 'node:assert/strict';
import test from 'node:test';
import { fieldMaps, shippedMapDocuments } from '#content/terrain/field-maps.ts';
import { fieldMapDocument, fieldMapFromDocument } from '#content/terrain/field-map-document.ts';
import { medievalVillage } from '#content/terrain/medieval-village.ts';
import { provingGround } from '#content/terrain/proving-ground.ts';
import { loadHeroes } from '#game/heroes/hero-catalog.ts';
import { HeroPractice } from '#game/session/hero-practice.ts';
import { MapScenarioRun } from '#game/session/map-scenario.ts';
import { SeededRandom } from '#game/session/random.ts';
import { buildTerrain } from '#game/terrain/build-terrain.ts';
import { createFlowField } from '#game/terrain/flow-field.ts';
import { readMapDocument, writeMapDocument } from '#game/terrain/map-document-io.ts';
import { areaContains, MapRegions, spawnPlace } from '#game/terrain/map-regions.ts';
import { mapRuntime } from '#game/terrain/map-runtime.ts';
import { placementNear } from '#game/terrain/placement.ts';
import { flatTerrain } from '#game/terrain/terrain.ts';
import { practiceStageSpec } from '#presentation/field/practice-scene.ts';

await loadHeroes(['hammer', 'rend']);

const clone = (value) => JSON.parse(JSON.stringify(value));
const reread = (doc) => {
  const read = readMapDocument(writeMapDocument(doc));
  assert.ok(read.ok, read.error);
  return read.value;
};
const regions = [
  { id: 'gate', area: { kind: 'rect', x: 0, z: 20, halfX: 3, halfZ: 1 }, tags: ['goal'] },
  { id: 'well', area: { kind: 'circle', x: -10, z: 0, radius: 2 }, tags: ['goal', 'water'] },
];

test('regions are found by id and tag, hold their points and give places inside them', () => {
  const named = new MapRegions(regions);
  assert.equal(named.contains('gate', { x: 3, z: 21 }), true, 'the edge counts');
  assert.equal(named.contains('gate', { x: 3.1, z: 20 }), false);
  assert.equal(named.contains('well', { x: -11, z: 1 }), true);
  assert.equal(named.contains('nowhere', { x: 0, z: 20 }), false);
  assert.deepEqual(
    named.tagged('goal').map(({ id }) => id),
    ['gate', 'well'],
  );
  assert.deepEqual(
    named.at({ x: -10, z: 0 }).map(({ id }) => id),
    ['well'],
  );
  // Drawn places stay in the region and repeat with the seed.
  const draw = (seed) => {
    const random = new SeededRandom(seed);
    return Array.from({ length: 40 }, () => named.spawnPoint('well', () => random.next()));
  };
  assert.ok(draw(3).every((p) => areaContains(regions[1].area, p)));
  assert.deepEqual(draw(3), draw(3));
  assert.notDeepEqual(draw(3), draw(4));
  // A fit that refuses the region falls back to the spawn's own position.
  const spawn = { id: 's', position: { x: 5, y: 0, z: 5 }, region: 'well' };
  assert.deepEqual(
    spawnPlace(
      spawn,
      named,
      () => 0.5,
      (p) => (p.x < -5 ? undefined : p),
    ),
    { x: 5, z: 5 },
  );
  // Kept off walls on a real map, and still inside the region.
  const ground = buildTerrain(provingGround);
  const fit = (p) => placementNear(ground, 0.5)(p, { next: () => 0 });
  const random = new SeededRandom(9);
  const place = spawnPlace(spawn, named, () => random.next(), fit);
  assert.ok(areaContains(regions[1].area, place));
});

test('an event can wait for the player to enter a region named by id', () => {
  const scenario = {
    target: 0,
    limit: 0,
    events: [
      { id: 'reach', when: { kind: 'region', region: 'gate' }, action: { kind: 'win' } },
      {
        id: 'drink',
        when: { kind: 'region', region: 'well' },
        action: { kind: 'score', points: 1 },
      },
    ],
  };
  const run = new MapScenarioRun(scenario, 30, [], regions);
  run.step(0, { x: 0, z: 0 });
  assert.equal(run.outcome, undefined);
  run.step(1, { x: -9, z: 1 });
  assert.equal(run.score, 1);
  run.step(2, { x: 2, z: 19.5 });
  assert.equal(run.outcome, 'win');
  assert.throws(() => new MapScenarioRun(scenario, 30), /names no region gate/);

  // The document refuses an event or a spawn that names a region it does not have.
  const doc = clone(shippedMapDocuments.proving);
  doc.rules.regions = regions;
  doc.rules.scenario = scenario;
  doc.rules.spawns.push({ id: 'foe', position: { x: 0, y: 0, z: 10 }, team: 1, region: 'gate' });
  const read = reread(doc);
  assert.deepEqual(read.rules.scenario.events[0].when, { kind: 'region', region: 'gate' });
  const missing = clone(doc);
  missing.rules.regions = regions.slice(1);
  assert.match(readMapDocument(missing).error, /^\$\.rules\.scenario\.events\[0\]\.when\.region/);
  missing.rules.scenario.events = [];
  assert.match(readMapDocument(missing).error, /^\$\.rules\.spawns\[1\]\.region: names no region/);
  // The runtime and the field map carry the regions and every spawn.
  assert.deepEqual(mapRuntime(read).regions, regions);
  const field = fieldMapFromDocument(read).value.map;
  assert.deepEqual(field.regions, regions);
  assert.deepEqual(
    field.spawns.map(({ id }) => id),
    ['player', 'foe'],
  );
  // And a field map writes them back.
  assert.deepEqual(fieldMapDocument(field, { meta: read.meta, scenario }).rules.regions, regions);
});

test('a map battle starts the other side at the spawns the map gives it', () => {
  const doc = clone(shippedMapDocuments.proving);
  doc.rules.regions = [{ id: 'yard', area: { kind: 'rect', x: 0, z: -12, halfX: 4, halfZ: 2 } }];
  doc.rules.spawns.push({ id: 'foe', position: { x: 0, y: 0, z: -12 }, team: 1, region: 'yard' });
  doc.rules.scenario = {
    target: 0,
    limit: 0,
    events: [{ id: 'last', when: { kind: 'soleSurvivor' }, action: { kind: 'win' } }],
  };
  const map = fieldMapFromDocument(reread(doc)).value.map;
  const game = new HeroPractice('hammer', 'practice', 5, map);
  assert.equal(game.encounter, 'map-battle');
  const foes = game.match.combatants.slice(1);
  assert.ok(foes.length > 1);
  for (const foe of foes)
    assert.ok(areaContains(doc.rules.regions[0].area, foe), `${foe.x},${foe.z}`);
  const again = new HeroPractice('hammer', 'practice', 5, map).match.combatants.slice(1);
  assert.deepEqual(
    again.map(({ x, z }) => [x, z]),
    foes.map(({ x, z }) => [x, z]),
  );
});

/** Walk a field's directions from `start` and return where it went. */
function follow(field, map, start, goal, steps = 400) {
  field.retarget(goal);
  let point = start;
  const path = [point];
  for (let i = 0; i < steps && Math.hypot(point.x - goal.x, point.z - goal.z) > 0.3; i++) {
    const dir = field.directionAt(point.x, point.z);
    if (!dir) break;
    point = map.move(point, dir.dx * 0.25, dir.dz * 0.25, 0);
    path.push(point);
  }
  return path;
}

test('navigation areas block or weigh the way and links join ground the grid does not', () => {
  const open = flatTerrain(40);
  const start = { x: 0, z: -10 },
    goal = { x: 0, z: 10 };
  const plain = createFlowField(open, { cell: 1 });
  plain.retarget(goal);
  const straight = plain.distanceAt(start.x, start.z);
  // A blocked band with a gap at the east: the way goes through the gap.
  const band = {
    areas: [{ area: { kind: 'rect', x: -4, z: 0, halfX: 16, halfZ: 1 }, blocked: true }],
  };
  const blocked = createFlowField(open, { cell: 1, hints: band });
  const around = follow(blocked, open, start, goal);
  assert.ok(Math.hypot(around.at(-1).x - goal.x, around.at(-1).z - goal.z) <= 0.3);
  // It may cut the gap's corner by less than a cell, never cross the band.
  assert.ok(
    around.every((p) => Math.abs(p.z) > 1 || p.x > 11),
    'the walk keeps out of the band',
  );
  blocked.retarget(goal);
  assert.ok(blocked.distanceAt(start.x, start.z) > straight + 10);
  // Mud in the middle costs triple; a dry way round is cheaper and taken.
  const mud = { areas: [{ area: { kind: 'circle', x: 0, z: 0, radius: 5 }, cost: 3 }] };
  const muddy = createFlowField(open, { cell: 1, hints: mud });
  const dry = follow(muddy, open, start, goal);
  assert.ok(
    dry.every((p) => Math.hypot(p.x, p.z) > 4),
    'the walk skirts the mud',
  );
  // A preferred road (cost below 1) pulls a path that would otherwise go straight.
  const road = { areas: [{ area: { kind: 'rect', x: 6, z: 0, halfX: 1, halfZ: 15 }, cost: 0.2 }] };
  const roads = createFlowField(open, { cell: 1, hints: road });
  assert.ok(follow(roads, open, start, goal).some((p) => Math.abs(p.x - 6) < 1.5));
  // A link across a wall the grid cannot cross: a ladder over the proving ground's wall.
  const proving = buildTerrain(provingGround);
  const over = { links: [{ from: { x: 0, z: 19 }, to: { x: 0, z: 23 }, cost: 1 }] };
  const ladder = createFlowField(proving, { hints: over });
  const walled = createFlowField(proving);
  ladder.retarget({ x: 0, z: 26 });
  walled.retarget({ x: 0, z: 26 });
  assert.ok(ladder.distanceAt(0, 16) < walled.distanceAt(0, 16) - 5);
  // At the foot of the ladder the field points over the wall, which only a climber can follow.
  const up = ladder.directionAt(0.1, 19.1);
  assert.ok(up.dz > 0.9, JSON.stringify(up));
  // Without both, the link leads one way only.
  ladder.retarget({ x: 0, z: 16 });
  walled.retarget({ x: 0, z: 16 });
  assert.equal(ladder.distanceAt(0, 23), walled.distanceAt(0, 23));
});

test('the document carries navigation hints to the monsters of a played map', () => {
  const doc = clone(shippedMapDocuments.proving);
  doc.rules.navigation = {
    radius: 0.5,
    areas: [{ area: { kind: 'rect', x: 0, z: 0, halfX: 2, halfZ: 2 }, cost: 4 }],
    links: [{ from: { x: 0, z: 19 }, to: { x: 0, z: 23 }, both: true }],
  };
  const read = reread(doc);
  assert.deepEqual(mapRuntime(read).navigation, {
    areas: doc.rules.navigation.areas,
    links: doc.rules.navigation.links,
  });
  assert.deepEqual(fieldMapFromDocument(read).value.map.navigation, mapRuntime(read).navigation);
  const bad = clone(doc);
  bad.rules.navigation.areas[0] = { area: bad.rules.navigation.areas[0].area };
  assert.match(readMapDocument(bad).error, /navigation\.areas\[0\]: must give a cost or block/);
  // A map without hints keeps the plain way-finding, and its runtime says nothing of them.
  assert.equal('navigation' in mapRuntime(shippedMapDocuments.village), false);
});

test('a placement may show any GLB its document lists, through to the stage', () => {
  const doc = clone(shippedMapDocuments.village);
  doc.visual.assets.push({
    id: 'kit/statue',
    uri: './assets/kit/statue.glb',
    name: 'Statue',
    shadows: 'receive',
    keepOrigin: true,
    bounds: { x: 0, z: 0, halfX: 0.5, halfZ: 0.5, height: 3 },
  });
  doc.visual.placements.push({
    id: 'statue',
    asset: 'kit/statue',
    position: { x: 4, y: 0, z: -4 },
    ground: true,
    yaw: Math.PI / 2,
    scale: 2,
  });
  const map = fieldMapFromDocument(reread(doc)).value.map;
  assert.deepEqual(map.props.at(-1).asset.id, 'kit/statue');
  // The village's own models are unchanged.
  assert.deepEqual(map.props.slice(0, -1), fieldMaps.village.props);
  const spec = practiceStageSpec(
    'hammer',
    'practice',
    { url: './hammer.glb', authored: false },
    map,
  );
  const statue = spec.models.find((model) => model.url === './assets/kit/statue.glb');
  assert.deepEqual(statue, {
    id: 'prop:kit/statue@2',
    url: './assets/kit/statue.glb',
    asset: 'prop:Statue@2',
    scale: 2,
    instances: 1,
    shadows: 'receive',
    keepOrigin: true,
  });
  const castle = spec.models.find((model) => model.id.startsWith('prop:castle@'));
  assert.equal(castle.url, './assets/terrain/medieval/castle.glb');
  // Written back, the placement names the same asset.
  const back = fieldMapDocument(map, { meta: doc.meta });
  assert.deepEqual(back.visual.assets.at(-1), doc.visual.assets.at(-1));
});

test('bodies name shared collider sets, and the village plays the same boxes from far less', () => {
  const doc = shippedMapDocuments.village;
  const size = writeMapDocument(doc).length;
  // Every baked box once per model instead of once per placement: from about 470 KB.
  assert.ok(size < 120_000, `${size} bytes`);
  const sets = new Map(doc.rules.colliders.map((set) => [set.id, set]));
  const named = doc.rules.bodies.filter((body) => body.colliders);
  assert.ok(named.length > 40);
  for (const body of named) {
    assert.ok(sets.has(body.colliders.set));
    assert.deepEqual(body.boxes, []);
  }
  // Exactly the boxes of the definition, box for box, and the same baked ground.
  assert.deepEqual(mapRuntime(doc).terrain, medievalVillage);
  const baked = buildTerrain(mapRuntime(reread(doc)).terrain);
  const defined = buildTerrain(medievalVillage);
  assert.deepEqual(baked.shapes, defined.shapes);
  assert.deepEqual(baked.placed, defined.placed);
  // A body may add its own boxes after its set's, and must name a set the document has.
  const extra = clone(doc);
  const body = extra.rules.bodies.find((b) => b.colliders);
  const own = { kind: 'wall', x: 0, z: 0, halfX: 0.1, halfZ: 0.1, height: 9 };
  body.boxes = [own];
  const index = extra.rules.bodies.indexOf(body);
  const placement = mapRuntime(reread(extra)).terrain.placements.find(
    (p) => p.x === body.position.x && p.z === body.position.z && p.colliders.at(-1).height === 9,
  );
  assert.deepEqual(placement.colliders.at(-1), own);
  extra.rules.bodies[index].colliders.set = 'medieval/none';
  assert.match(
    readMapDocument(extra).error,
    new RegExp(`^\\$\\.rules\\.bodies\\[${index}\\]\\.colliders\\.set: names no collider set`),
  );
  const row = clone(doc);
  row.rules.colliders[0].rows[0] = [0, 0, 1];
  assert.match(readMapDocument(row).error, /colliders\[0\]\.rows\[0\]: must be \[x, z, halfX/);
});
