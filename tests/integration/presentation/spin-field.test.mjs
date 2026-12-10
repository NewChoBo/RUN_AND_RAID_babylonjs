import assert from 'node:assert/strict';
import test from 'node:test';
import { kaikenFx } from '#content/combat/hero-fx/kaiken.ts';
import { combatAccentDraws } from '#presentation/combat/effects/combat-accent-draws.ts';
import { combatFxPreload } from '#presentation/combat/effects/fx-preload.ts';
import { moonDance } from '../../../src/game/heroes/kaiken/tuning.ts';
import { RAID_FRONT_Z, RaidMatch } from '../../../src/game/raid/raid-match.ts';

const ground = kaikenFx.skills.r.spinField.ground;
const frameOf = (match, reducedMotion = false) => ({
  view: match,
  subtick: 0,
  positions: match.combatants.map(({ x, z }) => ({ x, z })),
  height: () => 0,
  camera: { eye: { x: 0, y: 10, z: -10 }, look: { x: 0, y: 0, z: 0 } },
  reducedMotion,
});
const fieldIn = (draws) =>
  draws.find((draw) => draw.kind === 'disc' && draw.ink.pattern === ground.pattern);
const cutsIn = (draws) =>
  draws.filter((draw) => draw.kind === 'beam' && draw.ink.color === '#ffffff').length;

test('Kaiken R lays light over the reach of the spin and scribbles cuts, for every renderer', () => {
  const match = new RaidMatch(['kaiken', 'theresa', 'flare', 'jade']);
  const [kaiken] = match.combatants;
  Object.assign(kaiken, { x: 0, z: RAID_FRONT_Z - 4, rage: 100 });
  assert.equal(fieldIn(combatAccentDraws(frameOf(match))), undefined);
  assert.ok(match.cast(0, 3));
  for (let tick = 0; tick < 20; tick++) match.step(3);
  const draws = combatAccentDraws(frameOf(match));
  const field = fieldIn(draws);
  assert.ok(Math.abs(field.radius - moonDance.radius) < 1e-9, 'it reaches the radius of the hit');
  assert.ok(
    Math.abs(field.center.x - kaiken.x) < 1e-9 && Math.abs(field.center.z - kaiken.z) < 1e-9,
  );
  assert.equal(field.ink.color, ground.color);
  // With reduced motion the light stays and the cuts go.
  const still = combatAccentDraws(frameOf(match, true));
  assert.ok(fieldIn(still));
  assert.ok(cutsIn(draws) > cutsIn(still));
  while (kaiken.spin) match.step(3);
  assert.equal(fieldIn(combatAccentDraws(frameOf(match))), undefined);
});

test('the light of the field is baked while a match with Kaiken loads', () => {
  const { lights } = combatFxPreload([{ hero: 'kaiken' }]);
  assert.ok(
    lights.some(
      (light) =>
        light.color === ground.color &&
        light.pattern === ground.pattern &&
        light.roughness === ground.roughness,
    ),
  );
});
