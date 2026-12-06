import assert from 'node:assert/strict';
import test from 'node:test';
import { createLightMaskPixels } from '@run-and-raid/engine-core/runtime/light-mask.ts';
import { fadeOut, flashOut, heldFade, swell } from '@run-and-raid/engine-core/runtime/envelope.ts';

/** Mean alpha (0-1) of a mask on the circle at `radius` of its half-width. */
function ringAlpha(shape, radius) {
  const { size, pixels } = createLightMaskPixels(shape, 0);
  let sum = 0;
  const steps = 360;
  for (let i = 0; i < steps; i++) {
    const angle = (2 * Math.PI * i) / steps;
    const x = Math.floor(((1 + radius * Math.cos(angle)) * size) / 2);
    const y = Math.floor(((1 + radius * Math.sin(angle)) * size) / 2);
    sum += pixels[(Math.min(size - 1, y) * size + Math.min(size - 1, x)) * 4 + 3] / 255;
  }
  return sum / steps;
}

test('a light holds its full strength, then fades in a straight line', () => {
  assert.equal(heldFade(0, 30), 1);
  assert.equal(heldFade(10, 30), 1);
  assert.equal(heldFade(20, 30), 0.5);
  assert.equal(heldFade(30, 30), 0);
  assert.equal(heldFade(45, 30), 0);
  // A named hold replaces the default third.
  assert.equal(heldFade(12, 20, 12), 1);
  assert.equal(heldFade(16, 20, 12), 0.5);
  assert.equal(heldFade(5, 20, 0), 0.75);
  // A hold as long as the life is a light that stays, then goes out.
  assert.equal(heldFade(19, 20, 20), 1);
  assert.equal(heldFade(21, 20, 20), 0);
});

test('the fire and frost masks are strongest next to the edge of the area they mark', () => {
  // Fire: the burning band is brighter than the floor inside it and ends at the edge.
  assert.ok(ringAlpha('fire-rim', 0.9) > 1.6 * ringAlpha('fire-rim', 0.5));
  assert.ok(ringAlpha('fire-rim', 0.5) > 0.2);
  assert.ok(ringAlpha('fire-rim', 0.99) < 0.2);
  // Frost: a sheet over the whole patch with more ice toward the edge.
  assert.ok(ringAlpha('frost', 0.3) >= 0.3);
  assert.ok(ringAlpha('frost', 0.8) > ringAlpha('frost', 0.3));
  assert.ok(ringAlpha('frost', 0.99) < 0.05);
});

test('the brush mask breaks a stroke into streaks and gaps as its roughness rises', async () => {
  const { createBrushMaskPixels } = await import('@run-and-raid/engine-core/runtime/brush-mask.ts');
  const alphaOf = (roughness) => {
    const { width, height, pixels } = createBrushMaskPixels(roughness);
    const alpha = (x, y) => pixels[(y * width + x) * 4 + 3] / 255;
    const middle = [];
    for (let y = Math.floor(height * 0.35); y < height * 0.65; y++)
      for (let x = 0; x < width; x++) middle.push(alpha(x, y));
    let seam = 0;
    for (let y = 0; y < height; y++) seam += Math.abs(alpha(0, y) - alpha(width - 1, y)) / height;
    return {
      mean: middle.reduce((sum, value) => sum + value, 0) / middle.length,
      // Where a bristle lifted, only a faint wash of the stroke is left.
      gaps: middle.filter((value) => value < 0.35).length / middle.length,
      edge: alpha(width / 2, 0),
      seam,
    };
  };
  const even = alphaOf(0);
  const rough = alphaOf(0.75);
  // An even stroke is solid through its middle.
  assert.ok(even.mean > 0.95 && even.gaps === 0);
  // A rough one leaves real gaps but still prints most of the stroke, and its long edges are thin.
  assert.ok(rough.gaps > 0.1 && rough.gaps < 0.6, `gaps ${rough.gaps}`);
  assert.ok(rough.mean > 0.3 && rough.mean < even.mean, `mean ${rough.mean}`);
  assert.ok(rough.edge < 0.2);
  // The mask repeats along the stroke without a visible seam.
  assert.ok(rough.seam < 0.12, `seam ${rough.seam}`);
});

test('a burst mask lights its whole area; a halo is only lit near its centre', () => {
  // Share of the disc's area that is at least a quarter lit.
  const lit = (shape) => {
    const { size, pixels } = createLightMaskPixels(shape, 0);
    let inside = 0;
    let bright = 0;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const u = ((x + 0.5) * 2) / size - 1;
        const v = ((y + 0.5) * 2) / size - 1;
        if (u * u + v * v >= 1) continue;
        inside++;
        if (pixels[(y * size + x) * 4 + 3] >= 64) bright++;
      }
    return bright / inside;
  };
  assert.ok(lit('halo') < 0.4, `halo ${lit('halo')}`);
  assert.ok(lit('burst') > 0.75, `burst ${lit('burst')}`);
  // It still ends at the edge of the area and is brightest in the middle.
  assert.ok(ringAlpha('burst', 0.99) < 0.1);
  assert.ok(ringAlpha('burst', 0.1) > ringAlpha('burst', 0.8));
  assert.ok(ringAlpha('burst', 0.8) > 0.3);
});

test('each envelope has the shape its job needs', () => {
  // A straight fade, clamped at the end of the life.
  assert.equal(fadeOut(0), 1);
  assert.equal(fadeOut(0.25), 0.75);
  assert.equal(fadeOut(1.5), 0);
  // A flash loses most of itself early; sharpness 1 is the straight fade.
  assert.equal(flashOut(0), 1);
  assert.equal(flashOut(0.5), 0.25);
  assert.ok(flashOut(0.5, 3) < flashOut(0.5));
  assert.equal(flashOut(0.5, 1), fadeOut(0.5));
  // A swell starts and ends at nothing and peaks in the middle.
  assert.equal(swell(0), 0);
  assert.equal(swell(0.5), 1);
  assert.ok(swell(1) < 1e-9 && swell(2) < 1e-9);
});

test('scattered things are uneven but repeatable', async () => {
  const { scattered } = await import('#presentation/combat/effects/scatter.ts');
  assert.deepEqual(
    { ...scattered(7, 2, 6), spare: undefined },
    { ...scattered(7, 2, 6), spare: undefined },
  );
  const sizes = new Set();
  const gaps = [];
  for (let seed = 1; seed <= 30; seed++) {
    const things = Array.from({ length: 8 }, (_, index) => scattered(seed, index, 8));
    const angles = things.map(({ angle }) => angle);
    for (let i = 1; i < angles.length; i++) gaps.push(angles[i] - angles[i - 1]);
    for (const { size, smallness, delay, end } of things) {
      sizes.add(size);
      assert.ok(smallness >= 0 && smallness <= 1);
      assert.ok(delay >= 0 && delay < 0.3 && end >= 0.55 && end <= 1);
    }
  }
  assert.deepEqual([...sizes].sort(), [0.36, 0.62, 1]);
  // Neighbours keep their order around the circle but never sit evenly apart.
  const even = (2 * Math.PI) / 8;
  assert.ok(gaps.every((gap) => gap > 0.15 * even && gap < 1.85 * even));
  assert.ok(Math.max(...gaps) > 1.4 * even && Math.min(...gaps) < 0.6 * even);
});

test('a ring that leaves the chest comes down to the ground as its pulse spreads', async () => {
  const { RaidMatch } = await import('../../../src/game/raid/raid-match.ts');
  const { groundPulseLight, visibleActionEffect } =
    await import('#presentation/combat/effects/action-effects.ts');
  const { flareFx } = await import('#content/combat/hero-fx/flare.ts');
  const style = flareFx.skills.w.groundPulse;
  const match = new RaidMatch(['flare', 'abyss', 'longshot', 'jade']);
  for (let i = 0; i < 30; i++) match.step();
  assert.ok(match.cast(0, 1));
  const cast = match.tick;
  match.step();
  const cue = match.actions.find((action) => action.slot === 0 && action.skill === 1);
  const heightAt = (ticks, reduced = false) =>
    groundPulseLight(visibleActionEffect(match, cue, cast + ticks), reduced, 30).rings[0].height;
  const [rim] = style.rings;
  assert.ok(Math.abs(heightAt(0) - (rim.height + rim.startHeight)) < 1e-9);
  assert.ok(heightAt(2) < heightAt(0) && heightAt(2) > rim.height);
  assert.ok(Math.abs(heightAt(style.expandTicks) - rim.height) < 1e-9);
  // Without motion the ring is drawn where it ends up.
  assert.equal(heightAt(0, true), rim.height);
});

test('a void covers what is under it and is laid over the picture, not added to it', async () => {
  const { lightBlend } = await import('@run-and-raid/engine-core/fx.ts');
  assert.equal(lightBlend('void'), 'normal');
  assert.equal(lightBlend('mist'), 'normal');
  assert.equal(lightBlend('halo'), 'add');
  assert.equal(lightBlend(undefined), 'add');
  // All but opaque in the middle, still dark near the edge, and it ends at the edge.
  assert.ok(ringAlpha('void', 0.1) > 0.9);
  assert.ok(ringAlpha('void', 0.8) > 0.6);
  assert.ok(ringAlpha('void', 0.995) < 0.1);
  // A puff of gloom is soft all the way out and is laid over the picture too.
  assert.equal(lightBlend('gloom'), 'normal');
  assert.ok(ringAlpha('gloom', 0.1) > 0.7);
  assert.ok(ringAlpha('gloom', 0.6) > 0.3 && ringAlpha('gloom', 0.6) < ringAlpha('gloom', 0.1));
  assert.ok(ringAlpha('gloom', 0.97) < 0.05);
  // Abyss's fields are dark inks on that pattern.
  const { abyssFx } = await import('#content/combat/hero-fx/abyss.ts');
  const dark = (hex) => Math.max(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))) < 32;
  for (const style of [abyssFx.skills.w.fieldLight, abyssFx.skills.e.phaseAura]) {
    assert.equal(style.pattern, 'void');
    assert.ok(dark(style.color), style.color);
  }
  assert.equal(abyssFx.skills.r.vortex.fieldPattern, 'void');
  assert.ok(dark(abyssFx.skills.r.vortex.field) && dark(abyssFx.skills.r.vortex.core));
  // A dark field still shows where it ends: its rim has a colour of its own.
  assert.ok(!dark(abyssFx.skills.w.fieldLight.rimColor));
});
