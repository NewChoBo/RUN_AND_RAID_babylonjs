import assert from 'node:assert/strict';
import test from 'node:test';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { hitDraws, hitTextures } from '#presentation/combat/effects/hit-draws.ts';
import { impactColor } from '#presentation/combat/effects/impact-shape.ts';
import { preloadTextures } from '#presentation/combat/effects/fx-preload.ts';

const camera = { eye: { x: 0, y: 10, z: -10 }, look: { x: 0, y: 0, z: 0 } };

function hits(healthChanges, { tick = 1, subtick = 0, reducedMotion = false, viewerTeam } = {}) {
  const { combatants } = new RaidMatch();
  return hitDraws({
    view: { combatants, tick, healthChanges, result: null },
    subtick,
    positions: combatants,
    height: () => 0,
    camera,
    reducedMotion,
    ...(viewerTeam !== undefined && { viewerTeam }),
  });
}

const hit = (fields = {}) => ({
  visual: 'physical',
  tick: 1,
  from: 0,
  target: 2,
  amount: -28,
  x: 0,
  z: 2,
  elevation: 0,
  ...fields,
});

test('a physical hit opens chips in the plane facing the viewer, with one glint on its target', () => {
  const draws = hits([hit({ impact: 'heavy' }), hit({ impact: 'light', amount: -3 })]);
  const color = impactColor('physical');
  const chips = draws.filter(({ kind, ink }) => kind === 'shape' && ink.color === color);
  assert.equal(chips.length, 2 * 5);
  assert.ok(chips.every(({ shape, surface }) => shape === 'octahedron' && surface === 'flat'));
  // The burst stands in front of the target's body, toward the viewer.
  for (const { center } of chips) {
    assert.ok(center.y > 0.5 && center.y < 1.6);
    assert.ok(center.z < 2);
  }
  const glints = draws.filter(({ kind, ink }) => kind === 'sprite' && ink.pattern === 'glint');
  assert.equal(glints.length, 1);
  // The heavy hit's glint is the one shown, broken up as a heavy physical contact is.
  assert.equal(glints[0].ink.roughness, 0.75);
  assert.equal(glints[0].rotation, -0.38);
  assert.ok(glints[0].height < glints[0].width);
});

test('elements burst in their own shapes, and the contact light of an element lingers by it', () => {
  const fire = hits([hit({ visual: 'fire' })], { tick: 4 });
  const tongue = fire.find(({ kind, ink }) => kind === 'sprite' && ink.pattern === 'flame');
  assert.ok(tongue.height > tongue.width);
  assert.ok(fire.some(({ kind, ink }) => kind === 'sprite' && ink.pattern === 'haze'));
  for (const kind of ['magic', 'lightning']) {
    const draws = hits([hit({ visual: kind })], { tick: 2 });
    const flash = draws.find(({ ink }) => ink.texture && hitTextures.includes(ink.texture));
    assert.equal(flash.kind, 'sprite');
    assert.equal(flash.ink.color, impactColor(kind));
    assert.equal(flash.ink.blend, 'normal');
  }
  const poison = hits([hit({ visual: 'poison' })], { tick: 3 });
  const drops = poison.filter(({ kind, shape }) => kind === 'shape' && shape === 'sphere');
  assert.equal(drops.length, 4);
  assert.ok(drops[0].size.x > drops[3].size.x);
  // Reduced motion keeps every burst and drops the glints and the lingering lights.
  const still = hits([hit({ visual: 'ice' })], { tick: 3, reducedMotion: true });
  assert.ok(still.some(({ kind }) => kind === 'shape'));
  assert.ok(!still.some(({ kind }) => kind === 'sprite'));
});

test('a burst ends with its envelope, and none shows for heals, bosses, results or hidden targets', () => {
  assert.ok(hits([hit()], { tick: 7 }).length > 0);
  assert.deepEqual(hits([hit()], { tick: 8 }), []);
  assert.deepEqual(hits([hit({ amount: 12, visual: 'heal' })]), []);
  assert.deepEqual(hits([hit({ from: null })]), []);
  const { combatants } = new RaidMatch();
  const ended = hitDraws({
    view: { combatants, tick: 1, healthChanges: [hit()], result: { winner: 0 } },
    subtick: 0,
    positions: combatants,
    height: () => 0,
    camera,
    reducedMotion: false,
  });
  assert.deepEqual(ended, []);
  combatants[2].heroView.concealedUntil = 10;
  const concealed = hitDraws({
    view: { combatants, tick: 1, healthChanges: [hit()], result: null },
    subtick: 0,
    positions: combatants,
    height: () => 0,
    camera,
    reducedMotion: false,
    viewerTeam: combatants[0].team,
  });
  assert.deepEqual(concealed, []);
});

test('the bursts of magic and lightning are images every warm lists', () => {
  const listed = preloadTextures({ kits: [], textures: [] }).map(({ id }) => id);
  for (const texture of hitTextures) assert.ok(listed.includes(texture));
});
