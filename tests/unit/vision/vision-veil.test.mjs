import assert from 'node:assert/strict';
import test from 'node:test';
import { loadHeroes } from '../../../src/game/heroes/hero-catalog.ts';
import { HeroPractice } from '../../../src/game/session/hero-practice.ts';
import { createVeil, veilLook } from '../../../src/presentation/vision/veil.ts';

await loadHeroes(['hammer']);

/** The proving ground with its fog on and the hero walked north from the spawn to `z`. */
function walked(z) {
  const practice = new HeroPractice('hammer', 'terrain', 1);
  practice.vision = practice.fieldVision;
  const hero = practice.match.combatants[0];
  for (let at = hero.z; at <= z; at += 0.5) {
    hero.z = at;
    void practice.sight;
  }
  return { practice, hero, grid: practice.sight };
}
const cellOf = (grid, x, z) =>
  Math.floor((z - grid.minZ) / grid.cell) * grid.columns + Math.floor((x - grid.minX) / grid.cell);

test('the veil is clear where the side sees, dim where it saw, dark where it never looked', () => {
  const { hero, grid } = walked(5);
  const veil = createVeil(grid, 9);
  const drawn = veil.draw([hero], 1 / 60, true);
  assert.equal(drawn.kind, 'veil');
  assert.equal(drawn.heights, grid.heights, 'the sheet stands on the ground of the grid');
  const shade = (x, z) => drawn.shade[cellOf(grid, x, z)];
  assert.equal(shade(0, 5), 0);
  assert.ok(Math.abs(shade(0, -12) - veilLook.before) < 1e-6, 'the way walked');
  assert.ok(Math.abs(shade(25, 25) - veilLook.never) < 1e-6, 'far ground');
  assert.ok(Math.abs(shade(0, 45) - veilLook.never) < 1e-6, 'beyond the map, on the open field');
  // Near the edge of sight, seen ground already darkens.
  assert.ok(shade(0, 5 + 8.5) > 0.2 && shade(0, 5 + 8.5) < veilLook.before);
});

test('cell edges are softened and the veil eases between shades', () => {
  const { hero, grid } = walked(5);
  const veil = createVeil(grid, 9);
  veil.draw([hero], 1 / 60, true);
  // A seen cell beside never-seen ground is softened, not a hard step.
  const step = [...grid.state].findIndex((s, id) => s === 0 && grid.state[id + 1] === 2);
  const local = veil.draw([hero], 1 / 60, true);
  assert.ok(step >= 0);
  assert.ok(local.shade[step] < veilLook.never && local.shade[step + 1] > 0);
  // Walking on, newly seen ground lightens over a few frames, not at once.
  hero.z += 3;
  void grid.update([hero], hero.team);
  const ahead = cellOf(grid, 0, 5 + 10.5);
  const before = local.shade[ahead];
  let { version } = veil.draw([hero], 1 / 60, false);
  const after = local.shade[ahead];
  assert.ok(after < before && after > 0, `${before} -> ${after}`);
  const eased = version;
  for (let i = 0; i < 120; i++) ({ version } = veil.draw([hero], 1 / 60, false));
  assert.ok(version > eased);
  const settled = version;
  veil.draw([hero], 1 / 60, false);
  assert.equal(
    veil.draw([hero], 1 / 60, false).version,
    settled,
    'a settled veil stops asking to be uploaded',
  );
});

test('a body in ground the side does not see is hidden, and fades back in', async () => {
  const { createPracticeFrames } =
    await import('../../../src/presentation/field/practice-frame.ts');
  const { practice, hero } = walked(17);
  // Behind the north wall (x -4..4, z 20.5..21.5).
  const dummy = practice.match.combatants[1];
  Object.assign(dummy, { x: 0, z: 24, floor: 0 });
  const clips = { has: () => true, duration: () => 1 };
  const frames = createPracticeFrames(practice, {
    hero: clips,
    heroHeight: 1.8,
    boxes: { hero: { center: { x: 0, y: 1, z: 0 }, size: { x: 1, y: 2, z: 1 } } },
  });
  const frame = (dt) =>
    frames({
      position: hero,
      delta: { x: 0, z: 0 },
      height: 0,
      seconds: 0,
      dt,
      subtick: 0,
      reducedMotion: false,
    });
  const hidden = frame(1 / 60);
  assert.equal(hidden.actors[1].visible, false);
  assert.equal(hidden.sees(0, 24), false);
  assert.equal(hidden.sees(0, 18), true);
  // Seen again, it fades in over a few frames.
  Object.assign(dummy, { x: 3, z: 17 });
  const fading = frame(1 / 60);
  assert.ok(fading.actors[1].opacity > 0 && fading.actors[1].opacity < 1);
  for (let i = 0; i < 30; i++) frame(1 / 60);
  assert.equal(frame(1 / 60).actors[1].opacity, undefined);
});
