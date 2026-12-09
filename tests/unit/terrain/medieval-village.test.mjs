import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTerrain } from '../../../src/game/terrain/build-terrain.ts';
import { createFlowField } from '../../../src/game/terrain/flow-field.ts';
import { medievalVillage } from '../../../src/content/terrain/medieval-village.ts';
import { fieldMaps } from '../../../src/content/terrain/field-maps.ts';
import { terrainStatics } from '../../../src/presentation/terrain/terrain-statics.ts';

const village = buildTerrain(medievalVillage);

test('a placed object stands on the ground under it, with its colliders turned and set on it', () => {
  const crate = { x: 0, z: 0, halfX: 1, halfZ: 0.5, height: 1, kind: 'platform' };
  const spec = {
    id: 'yard',
    sizeX: 20,
    sizeZ: 20,
    cell: 0.5,
    base: 0,
    spawn: { x: 0, z: -8 },
    shapes: [{ kind: 'platform', x: 5, z: 5, halfX: 3, halfZ: 3, top: 2 }],
    placements: [
      // On open ground, on the ledge, turned a quarter, and wholly off the map.
      { x: -5, z: 0, colliders: [crate] },
      { x: 5, z: 5, turns: 1, colliders: [{ ...crate, x: 0.5 }] },
      { x: 30, z: 0, colliders: [{ ...crate, kind: 'wall' }] },
    ],
  };
  const yard = buildTerrain(spec);
  assert.deepEqual(yard.placed, [0, 2, 0]);
  // A crate is jumped onto: its top is ground a body stands on, too high to walk up.
  assert.equal(yard.groundAt(-5, 0), 1);
  assert.equal(yard.standable(-5, 0, 1), true);
  assert.equal(yard.standable(-5, 0, 0), false);
  // The quarter turn swaps its extents and turns its offset: (0.5, 0) becomes (0, -0.5).
  assert.equal(yard.groundAt(5, 4.5 - 0.9), 3);
  assert.equal(yard.groundAt(5 + 0.7, 4.5), 2, 'its long side now runs along z');
  // Nothing off the map reaches its edge.
  assert.equal(yard.standable(9.9, 0, 0), true);
});

test('the village starts on open ground, and every part of it is walked to from the start', () => {
  const { spawn } = medievalVillage;
  assert.ok(village.standable(spawn.x, spawn.z, Infinity));
  const field = createFlowField(village, { radius: 0.5 });
  field.retarget(spawn);
  // The plaza, the castle plateau up its ramp, the ridge top past the castle, the windmill hill.
  for (const [name, x, z, floor] of [
    ['plaza', 0, -9, 0],
    ['plateau', -8, 28, 3.5],
    ['ridge', 33, 10, 6],
    ['windmill hill', -18, -24],
  ]) {
    assert.ok(Number.isFinite(field.distanceAt(x, z)), `${name} is reached`);
    if (floor !== undefined) assert.equal(village.groundAt(x, z), floor, `${name} height`);
  }
  assert.ok(village.groundAt(-24, -24) > 1.5, 'the windmill stands on a hill');
});

test('the ridge is a cliff: it is dropped from, not climbed, beside its face', () => {
  // Bodies keep off the rocks at its foot, and its edge is far too high to step up.
  assert.equal(village.standable(25, 4.5, Infinity), false, 'a rock at the cliff foot');
  const below = { x: 21, z: 8 };
  const end = village.move(below, 6, 0, 0, 0.5);
  assert.ok(end.x < 26, `stopped below the cliff at ${end.x}`);
});

test('buildings, trees and cliffs stop bodies and block sight; crates and rocks are stood on', () => {
  // Nothing walks into a building, a tree's trunk or a well from the ground around it.
  for (const [model, x, z, floor] of [
    ['tavern', -12, 8, 0],
    ['home-a', -9, -13, 0],
    ['castle', 0, 33, 3.5],
    ['well', 0, -4, 0],
    ['tree', -35, 15, village.supportAt(-35, 13, 0)],
  ])
    assert.equal(village.standable(x, z, floor), false, model);
  // But a body high enough stands on a roof: the boxes are baked from the model's own shape.
  const roof = village.groundAt(-12, 8);
  assert.ok(roof > 4, `the tavern's roof is ${roof} m up`);
  assert.equal(village.supportAt(-12, 8, roof), roof);
  // The tavern hides the plaza's north-west corner from the road behind it.
  assert.ok(village.rayBlocked({ x: -12, z: 14, y: 1.5 }, { x: -12, z: 2, y: 1 }));
  // Barrels and crates are low enough to jump onto.
  for (const [model, x, z] of [
    ['barrel', 14, 10],
    ['crate', 4, 10.5],
  ]) {
    const top = village.groundAt(x, z);
    assert.ok(top > 0.45 && top < 3.2, `${model} top ${top}`);
    assert.equal(village.standable(x, z, top), true, `${model} is stood on`);
  }
});

test('raised ground and ramps are laid with the meadow surface; placed objects are not boxes', () => {
  const map = fieldMaps.village;
  const surface = { url: 'ground.webp', asset: 'ground', repeatMetres: 4 };
  const statics = terrainStatics(map.spec, map.look, surface);
  const surfaces = statics.filter((s) => s.kind === 'ground');
  const platforms = map.spec.shapes.filter((shape) => shape.kind === 'platform');
  const ramps = map.spec.shapes.filter((shape) => shape.kind === 'ramp');
  assert.equal(surfaces.length, platforms.length + ramps.length);
  const rampSurface = surfaces.find((s) => s.heights);
  assert.deepEqual(rampSurface.heights, [0, 0, 3.5, 3.5], 'rises north along the castle ramp');
  // Without a surface the boxes stay as they were.
  assert.ok(terrainStatics(map.spec).every((s) => s.kind === 'instances'));
});

test('placed models stand on the ground under them, not on the walls they add themselves', async () => {
  const { propNodes } = await import('../../../src/presentation/survivors/survival-scene.ts');
  const map = fieldMaps.village;
  const nodes = propNodes(map.props, village.placed);
  // The ground the map's shapes lay, with nothing placed on it.
  const bare = buildTerrain({ ...map.spec, placements: [] });
  for (const [index, prop] of map.props.entries()) {
    const inside = Math.abs(prop.x) <= 40 && Math.abs(prop.z) <= 40;
    const ground = prop.y ?? (inside ? bare.groundAt(prop.x, prop.z) : 0);
    assert.equal(nodes[index].position.y, ground, `${prop.model} at (${prop.x}, ${prop.z})`);
  }
  const at = (model) => nodes[map.props.findIndex((prop) => prop.model === model)].position.y;
  assert.equal(at('tavern'), 0);
  assert.equal(at('castle'), 3.5, 'on the plateau');
  assert.ok(at('windmill') > 2.5, 'on its hill');
});

test('lightning, gems and bursts are drawn on the ground where they fall, up on a ledge too', async () => {
  const { survivalRunDraws } =
    await import('../../../src/presentation/survivors/survival-scene.ts');
  const groundAt = (x, z) => village.groundAt(x, z);
  const on = { x: -8, z: 28 }; // on the castle plateau, 3.5 m up
  const run = {
    gems: [{ id: 1, value: 1, ...on }],
    flourishes: [{ kind: 'blast', tick: 0, radius: 2, ...on }],
    telegraphs: [],
    mended: [],
    strikes: [
      { ...on, radius: 2, warnedTick: 0, strikeTick: 10 },
      { x: 8, z: 28, radius: 2, warnedTick: 0, strikeTick: 2 },
    ],
  };
  const draws = survivalRunDraws(run, 5, { seconds: 0, groundAt });
  const lowest = Math.min(
    ...draws.flatMap((draw) =>
      draw.kind === 'beam' ? [draw.from.y, draw.to.y] : draw.center ? [draw.center.y] : [],
    ),
  );
  assert.ok(lowest >= 3.5, `nothing sinks into the plateau: lowest at ${lowest}`);
});

test('a lightning ring astride a cliff lies on the ground on both sides of it', async () => {
  const { survivalRunDraws } =
    await import('../../../src/presentation/survivors/survival-scene.ts');
  const groundAt = (x, z) => village.groundAt(x, z);
  // Across the plateau's front edge (z = 22) beside the ramp.
  const run = {
    gems: [],
    flourishes: [],
    telegraphs: [],
    mended: [],
    strikes: [{ x: 10, z: 22, radius: 2, warnedTick: 0, strikeTick: 10 }],
  };
  const [ring] = survivalRunDraws(run, 5, { seconds: 0, groundAt });
  assert.equal(ring.kind, 'polyline');
  const heights = new Set(ring.points.map(({ y }) => Math.round(y * 10) / 10));
  assert.ok(heights.has(0.1) && heights.has(3.6), [...heights].join(', '));
});

test('the baked collision boxes match the models they were baked from', async () => {
  const { execFileSync } = await import('node:child_process');
  // Fails when a model changed without baking again: node tools/terrain/bake-colliders.mjs
  execFileSync(process.execPath, ['tools/terrain/bake-colliders.mjs', '--check'], {
    stdio: 'pipe',
  });
});
