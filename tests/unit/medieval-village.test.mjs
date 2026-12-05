import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTerrain } from '../../src/game/terrain/build-terrain.ts';
import { createFlowField } from '../../src/game/terrain/flow-field.ts';
import { medievalVillage, villageProps } from '../../src/content/terrain/medieval-village.ts';
import { medievalModels, propWall } from '../../src/content/terrain/medieval-props.ts';
import { fieldMaps } from '../../src/content/terrain/field-maps.ts';
import { terrainStatics } from '../../src/presentation/terrain/terrain-statics.ts';

const village = buildTerrain(medievalVillage);

test('a solid prop stops bodies at its turned footprint, as tall as its model', () => {
  const prop = { model: 'tavern', x: 10, z: -4, scale: 6, solid: 1 };
  const model = medievalModels.tavern;
  const straight = propWall(prop);
  assert.ok(Math.abs(straight.halfX - model.halfX * 6) < 1e-9);
  assert.ok(Math.abs(straight.halfZ - model.halfZ * 6) < 1e-9);
  assert.ok(Math.abs(straight.top - model.height * 6) < 1e-9);
  // A quarter turn swaps its extents; one standing on a ledge rises with it.
  const turned = propWall({ ...prop, turns: 1, y: 3.5 });
  assert.ok(Math.abs(turned.halfX - straight.halfZ) < 1e-9);
  assert.ok(Math.abs(turned.halfZ - straight.halfX) < 1e-9);
  assert.ok(Math.abs(turned.top - straight.top - 3.5) < 1e-9);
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

test('every solid model stands inside the map, and buildings and walls block sight', () => {
  for (const prop of villageProps.filter(
    (p) => p.solid && Math.abs(p.x) < 40 && Math.abs(p.z) < 40,
  ))
    assert.equal(village.standable(prop.x, prop.z, Infinity), false, prop.model);
  // The tavern hides the plaza's north-west corner from the road behind it.
  assert.ok(village.rayBlocked({ x: -12, z: 14, y: 1.5 }, { x: -12, z: 2, y: 1 }));
});

test('raised ground and ramps are laid with the meadow surface; solid models are drawn as models', () => {
  const map = fieldMaps.village;
  const surface = { url: 'ground.webp', asset: 'ground', repeatMetres: 4 };
  const statics = terrainStatics({ ...map.spec, shapes: map.drawn }, map.look, surface);
  const surfaces = statics.filter((s) => s.kind === 'ground');
  const platforms = map.drawn.filter((shape) => shape.kind === 'platform');
  const ramps = map.drawn.filter((shape) => shape.kind === 'ramp');
  assert.equal(surfaces.length, platforms.length + ramps.length);
  const rampSurface = surfaces.find((s) => s.heights);
  assert.deepEqual(rampSurface.heights, [0, 0, 3.5, 3.5], 'rises north along the castle ramp');
  // Without a surface the boxes stay as they were.
  assert.ok(terrainStatics(map.spec).every((s) => s.kind === 'instances'));
});
