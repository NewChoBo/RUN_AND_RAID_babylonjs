import assert from 'node:assert/strict';
import test from 'node:test';
import { frozeTuning } from '../../../src/game/heroes/froze/tuning.ts';
import { combatantHeight } from '../../../src/game/combat/combatant-height.ts';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { pawnConditions } from '../../../src/game/combat/pawn-feedback.ts';
import {
  silenceIcon,
  statusMarkColors,
  statusMarkDraws,
} from '#presentation/combat/effects/status/status-marks.ts';
import { preloadTextures } from '#presentation/combat/effects/fx-preload.ts';
import { t as translate } from '#content/locales/locale.ts';

const camera = { eye: { x: 0, y: 10, z: -10 }, look: { x: 0, y: 0, z: 0 } };

function field() {
  const positions = [
    { x: -2, z: 1 },
    { x: 2, z: 3 },
    { x: -2, z: 3 },
    { x: 2, z: 1 },
  ];
  const barHeight = (slot) => 1.8 + slot / 4;
  const draw = (view, subtick = 0, viewerTeam = 0, reducedMotion = false) =>
    statusMarkDraws({
      view,
      subtick,
      positions,
      height: (slot) => combatantHeight(view.combatants[slot], subtick),
      barHeight,
      camera,
      reducedMotion,
      viewerTeam,
      statusName: (name) => translate('combat', name),
    });
  return { positions, barHeight, draw };
}

const near = (a, b) => Math.abs(a - b) < 1e-9;
/** The ground glows under the combatant standing at `point`, by colour. */
const glows = (draws, point) =>
  draws.filter(
    ({ kind, ink, center }) =>
      kind === 'disc' &&
      ink.pattern === 'status-spread' &&
      near(center.x, point.x) &&
      near(center.z, point.z),
  );
/** The ribbons of a mark of this colour: bands, strokes and filled shapes. */
const ribbons = (draws, color) =>
  draws.filter(({ kind, ink }) => kind === 'polyline' && ink.color === color);
const labels = (draws) => draws.filter(({ kind }) => kind === 'label');
const words = (label) => label.lines.flat().map(({ text }) => text);
/** The stars' amber wake: the bands of a stun brighten toward their stars, with little blue. */
const stunWakes = (draws) =>
  draws.filter(({ kind, ink }) => kind === 'polyline' && ink.color.endsWith('08'));

test('Froze stuns both rivals before the delayed slow shows, then clears the ankle bands', () => {
  const { positions, barHeight, draw } = field();
  const match = new RaidMatch(['froze', 'jade', 'hammer', 'longshot']);
  for (const runner of match.combatants) Object.assign(runner, { basic: 9999, x: 0, z: 0 });
  assert.deepEqual(draw(match), []);
  match.combatants[0].rage = 100;
  assert.ok(match.cast(0, 3));
  for (let i = 1; i < frozeTuning.r.windupFrames; i++) match.step();
  match.step();
  let draws = draw(match);
  // Each stunned, frostbitten rival is lit under its feet in both colours and named over its head.
  for (const slot of [2, 3]) {
    const lit = glows(draws, positions[slot]);
    assert.deepEqual(
      lit.map(({ ink }) => ink.color),
      ['#ffc457', '#94f4ff'],
    );
    assert.equal(lit[0].center.y, 0.024);
  }
  const names = labels(draws);
  assert.equal(names.length, 2);
  assert.deepEqual(words(names[0]), [
    translate('combat', 'stun'),
    translate('combat', 'frostbite'),
  ]);
  assert.equal(names[0].lines.length, 1);
  assert.equal(names[0].outline, '#211d26');
  // Three stars circle above each health bar, each a pair of crossed faces with a white heart.
  const stars = ribbons(draws, '#ffc23a');
  assert.equal(stars.length, 2 * 3 * 2);
  for (const star of stars)
    assert.ok(Math.min(...star.points.map(({ y }) => y)) > barHeight(2) + 0.11);
  const firstGlow = glows(draws, positions[2])[0].radius;
  const firstStar = stars[0].points[0];
  draws = draw(match, 0.5);
  assert.ok(glows(draws, positions[2])[0].radius > firstGlow);
  assert.notDeepEqual(ribbons(draws, '#ffc23a')[0].points[0], firstStar);
  // Reduced motion holds the stars and the glow still.
  const still = draw(match, 0.25, 0, true);
  match.step();
  assert.deepEqual(draw(match, 0.75, 0, true), still);
  while (match.combatants[2].stunned) match.step();
  assert.equal(stunWakes(draws).length, 2 * 3 * 4);
  draws = draw(match);
  assert.equal(stunWakes(draws).length, 0);
  // Three arcs round each pair of ankles, each with a drip under it.
  assert.equal(ribbons(draws, statusMarkColors.slow).length, 2 * 3 * 2);
  while (match.combatants[2].slowed) match.step();
  draws = draw(match);
  assert.equal(ribbons(draws, statusMarkColors.slow).length, 0);
  assert.ok(ribbons(draws, statusMarkColors.frostbite).length > 0);
  assert.deepEqual(
    glows(draws, positions[2]).map(({ ink }) => ink.color),
    ['#94f4ff'],
  );
  const expires = match.combatants[0].heroView.frostbiteUntil.get(2);
  while (match.tick < expires) match.step();
  assert.deepEqual(draw(match), []);
});

test('the lance shows both slow and frostbite colours, then keeps the mark after slow expires', () => {
  const { draw, positions } = field();
  const match = new RaidMatch(['froze', 'jade', 'hammer', 'longshot']);
  for (const [slot, runner] of match.combatants.entries())
    Object.assign(runner, positions[slot], { basic: 9999 });
  assert.ok(match.cast(0, 0, 2));
  assert.equal(ribbons(draw(match), statusMarkColors.frostbite).length, 0);
  while (!match.healthChanges.some((hit) => hit.target === 2) && match.tick < 25) match.step();
  let draws = draw(match);
  assert.deepEqual(
    new Set(glows(draws, positions[2]).map(({ ink }) => ink.color)),
    new Set(['#94f4ff', '#86baff']),
  );
  assert.deepEqual(words(labels(draws)[0]), [
    translate('combat', 'frostbite'),
    translate('combat', 'slowed'),
  ]);
  assert.equal(pawnConditions(match, match.combatants[2]).frostbite, 120);
  while (match.combatants[2].slowed) match.step();
  draws = draw(match);
  assert.ok(ribbons(draws, statusMarkColors.frostbite).length > 0);
  assert.equal(ribbons(draws, statusMarkColors.slow).length, 0);
  assert.deepEqual(
    glows(draws, positions[2]).map(({ ink }) => ink.color),
    ['#94f4ff'],
  );
});

test('status marks follow the player in the air, stack, and vanish on concealment, death or result', () => {
  const { positions, barHeight, draw } = field();
  const match = new RaidMatch(['freesia', 'jade', 'hammer', 'longshot']);
  assert.ok(match.cast(0, 2));
  const runner = match.combatants[0];
  Object.assign(runner, {
    jumping: 10,
    silenced: 10,
    blindUntil: 12,
    taunt: { from: 2, until: 6 },
    hasteTicks: 10,
  });
  let draws = draw(match, 0.5);
  const height = combatantHeight(runner, 0.5);
  // The silence icon, then the taunt and blind glyphs, from left to right over the bar.
  const silence = draws.find(({ ink }) => ink?.texture === silenceIcon);
  assert.equal(silence.kind, 'sprite');
  const taunt = ribbons(draws, statusMarkColors.taunt);
  const blind = ribbons(draws, statusMarkColors.blind);
  assert.equal(taunt.length, 4);
  const middle = (strokes) => {
    const points = strokes.flatMap(({ points }) => points);
    return points.reduce((sum, { x }) => sum + x, 0) / points.length;
  };
  assert.ok(silence.center.x < middle(taunt) && middle(taunt) < middle(blind));
  assert.equal(silence.center.y, height + barHeight(0) + 0.32);
  // Haste curls rise round the ankles.
  const haste = ribbons(draws, statusMarkColors.haste);
  assert.ok(Math.min(...haste.flatMap(({ points }) => points.map(({ y }) => y))) >= height + 0.29);
  const [glow] = glows(draws, positions[0]);
  assert.ok(height > glow.center.y);
  positions[0].x += 0.5;
  runner.stunned = 6;
  draws = draw(match, 0.5);
  assert.equal(glows(draws, positions[0]).length, 4);
  const stars = ribbons(draws, '#ffc23a');
  const crownTop = Math.max(...stars.flatMap(({ points }) => points.map(({ y }) => y)));
  const lifted = draws.find(({ ink }) => ink?.texture === silenceIcon);
  assert.ok(lifted.center.y - lifted.height / 2 > crownTop);
  // A rival that cannot see the concealed runner sees none of its marks.
  assert.deepEqual(draw(match, 0.5, 1), []);
  const expired = { tick: 12, combatants: match.combatants, result: null };
  draws = draw(expired);
  assert.equal(ribbons(draws, statusMarkColors.blind).length, 0);
  assert.equal(ribbons(draws, statusMarkColors.taunt).length, 0);
  assert.ok(draws.some(({ ink }) => ink?.texture === silenceIcon));
  runner.respawn = 3;
  assert.deepEqual(draw(match), []);
  runner.respawn = 0;
  assert.deepEqual(
    draw({ tick: match.tick, combatants: match.combatants, result: { reason: 'time', winner: 0 } }),
    [],
  );
});

test('the silence icon is an image every warm lists', () => {
  const icon = preloadTextures({ kits: [], textures: [] }).find(({ id }) => id === silenceIcon);
  assert.equal(icon.mask, 'alpha');
  assert.ok(icon.url.endsWith('/silence.svg'));
});
