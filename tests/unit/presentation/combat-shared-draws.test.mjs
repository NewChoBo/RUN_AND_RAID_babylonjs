import assert from 'node:assert/strict';
import test from 'node:test';
import { createLightMaskPixels } from '@run-and-raid/engine-core/runtime/light-mask.ts';
import { combatSharedDraws } from '#presentation/combat/effects/combat-shared-draws.ts';
import { flameSprites } from '#presentation/combat/effects/flame-sprites.ts';

const camera = { eye: { x: 0, y: 10, z: -10 }, look: { x: 0, y: 0, z: 0 } };

/** A combatant of a hero with nothing going on. */
const combatant = (slot, hero, fields = {}) => ({
  slot,
  hero,
  team: 0,
  x: slot * 3,
  z: 0,
  tickRate: 30,
  respawn: 0,
  hp: 100,
  floor: 0,
  afflictions: [],
  slows: [],
  blindUntil: 0,
  heroView: {},
  ...fields,
});

/** The shared effects of a view with these combatants and events. */
function frame(combatants, { tick = 0, areaImpacts = [], reducedMotion = false } = {}) {
  return combatSharedDraws({
    view: {
      tick,
      combatants,
      actions: [],
      areaImpacts,
      projectiles: [],
      endedProjectiles: [],
      homingShots: [],
      healthChanges: [],
      healingFlights: [],
    },
    subtick: 0,
    positions: combatants.map(({ x, z }) => ({ x, z })),
    height: (slot) => (slot === 1 ? 0.5 : 0),
    camera,
    reducedMotion,
  });
}

test('a ward orb floats over its hero, then over the ally it warded last', () => {
  const [orb, glow] = frame([combatant(0, 'jade'), combatant(1, 'hammer')]);
  assert.equal(orb.kind, 'shape');
  assert.equal(orb.shape, 'sphere');
  // A solid ball, lit by its own light.
  assert.equal(orb.surface, undefined);
  assert.equal(glow.surface, 'flat');
  assert.equal(glow.ink.blend, 'add');
  assert.deepEqual(orb.center, { x: 0, y: 2, z: 0 });
  assert.equal(orb.size.x, 0.31);
  const [warded] = frame([combatant(0, 'jade', { lastWard: 1 }), combatant(1, 'hammer')]);
  assert.deepEqual(warded.center, { x: 3, y: 2.5, z: 0 });
  assert.deepEqual(frame([combatant(0, 'jade', { respawn: 30 }), combatant(1, 'hammer')]), []);
});

test("a decoy's burst flashes and widens at its middle, and not with reduced motion", () => {
  const impact = { slot: 0, skill: 2, tick: 0, x: 4, z: 5, radius: 2 };
  const flashes = (tick, reducedMotion) =>
    frame([combatant(0, 'freesia')], { tick, areaImpacts: [impact], reducedMotion });
  const [start] = flashes(0);
  assert.equal(start.kind, 'sprite');
  assert.equal(start.ink.pattern, 'glint');
  assert.equal(start.ink.blend, 'add');
  assert.deepEqual(start.center, { x: 4, y: 0.94, z: 5 });
  const [later] = flashes(4);
  assert.ok(later.width > start.width && later.ink.opacity < start.ink.opacity);
  assert.deepEqual(flashes(9), [], 'the flash is over by 0.26 s');
  assert.deepEqual(flashes(0, true), []);
});

test('a flame stands on the bottom of its sprite and narrows to a tip, with a core on the same embers', () => {
  const { size, pixels } = createLightMaskPixels('flame', 0);
  const alpha = (x, y) => pixels[(y * size + x) * 4 + 3];
  const row = (y) => Array.from({ length: size }, (_, x) => alpha(x, y));
  const width = (y) => row(y).filter((value) => value > 40).length;
  // Row 0 is the bottom of the sprite.
  assert.ok(width(Math.round(size * 0.25)) > width(Math.round(size * 0.85)));
  assert.ok(Math.max(...row(size - 1)) < 20, 'the tip fades out');
  assert.equal(alpha(0, size / 2), 0, 'the sides stay clear');
  const [tongue, core] = flameSprites({ x: 1, y: 2, z: 3 }, 0.8, 2, 1);
  assert.equal(tongue.ink.pattern, 'flame');
  assert.equal(tongue.ink.blend, 'normal');
  assert.equal(core.ink.blend, 'add');
  assert.ok(core.width < tongue.width && core.height < tongue.height);
  assert.ok(
    Math.abs(core.center.y - core.height / 2 - (tongue.center.y - tongue.height / 2)) < 1e-9,
  );
  assert.deepEqual(flameSprites({ x: 0, y: 0, z: 0 }, 1, 1, 0), []);
});

test("a hunter's quarry is marked over its health bar with the hunter's particle", () => {
  const draws = combatSharedDraws({
    view: {
      tick: 0,
      combatants: [
        combatant(0, 'swift', { heroView: { quarry: 1 }, floor: 0 }),
        combatant(1, 'hammer', { floor: 0.5 }),
      ],
      actions: [],
      areaImpacts: [],
      projectiles: [],
      endedProjectiles: [],
      homingShots: [],
      healthChanges: [],
      healingFlights: [],
    },
    subtick: 0,
    positions: [
      { x: 0, z: 0 },
      { x: 3, z: 1 },
    ],
    height: (slot) => slot * 0.5,
    barHeight: (slot) => (slot === 1 ? 2.5 : 2),
    camera,
    reducedMotion: false,
  });
  const marks = draws.filter(({ ink }) => ink.texture?.endsWith('spark_05.png'));
  assert.equal(marks.length, 2);
  assert.deepEqual(marks[0].center, { x: 3, y: 3, z: 1 });
  assert.ok(marks[1].width < marks[0].width);
  // Without the image a driver draws the glint it falls back on.
  assert.ok(marks.every(({ ink }) => ink.pattern === 'glint'));
});
