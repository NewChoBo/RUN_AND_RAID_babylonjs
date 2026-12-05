import assert from 'node:assert/strict';
import test from 'node:test';
import { burstStrays, whirlStrays } from '#content/combat/stray-strokes.ts';
import { combatStrayDraws } from '#presentation/combat/stray-stroke-draws.ts';
import { sampleStrayStrokes } from '#presentation/combat/stray-strokes.ts';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import { RaidMatch } from '../../src/game/raid/raid-match.ts';

const lengthOf = ({ points }) =>
  points
    .slice(1)
    .reduce((sum, to, i) => sum + Math.hypot(to.x - points[i].x, to.z - points[i].z), 0);

test('stray strokes are the same on every draw of a tick and gone when their life is over', () => {
  const first = sampleStrayStrokes(burstStrays, 41, 3, 2);
  assert.deepEqual(sampleStrayStrokes(burstStrays, 41, 3, 2), first);
  assert.ok(first.length > 0);
  assert.notDeepEqual(sampleStrayStrokes(burstStrays, 42, 3, 2), first);
  assert.deepEqual(sampleStrayStrokes(burstStrays, 41, 3, -1), []);
  assert.deepEqual(sampleStrayStrokes(burstStrays, 41, 3, burstStrays.lifeTicks), []);
});

test('stray strokes are uneven: mixed sizes, uneven spacing, their own bends and some gaps', () => {
  const lengths = [];
  const gaps = [];
  let whole = 0;
  let pieces = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const strokes = sampleStrayStrokes(burstStrays, seed, 3, 2.5, 12);
    const angles = strokes
      .map(({ points }) => Math.atan2(points[0].x, points[0].z))
      .sort((a, b) => a - b);
    for (let i = 1; i < angles.length; i++) gaps.push(angles[i] - angles[i - 1]);
    for (const stroke of strokes) {
      lengths.push(lengthOf(stroke));
      if (stroke.points.length === 4) whole++;
      else pieces++;
      // A stroke stays near the edge it left and inside its reach.
      for (const { x, z } of stroke.points) {
        const distance = Math.hypot(x, z);
        assert.ok(distance > 3 * 0.8 && distance < 3 * 1.9, `distance ${distance}`);
      }
      assert.ok(stroke.opacity > 0 && stroke.opacity <= burstStrays.opacity);
    }
  }
  const spread = (values) => Math.max(...values) / Math.min(...values.filter((v) => v > 1e-3));
  // The longest strokes are several times the shortest, and no two neighbours sit evenly apart.
  assert.ok(spread(lengths) > 4, `length spread ${spread(lengths)}`);
  assert.ok(spread(gaps) > 3, `gap spread ${spread(gaps)}`);
  assert.ok(whole > 0 && pieces > 0);
});

test('a spin flings its strokes along the turn, a burst sends them outward', () => {
  const along = (style) => {
    let sum = 0;
    let count = 0;
    for (let seed = 1; seed <= 30; seed++)
      for (const { points } of sampleStrayStrokes(style, seed, 3, 1)) {
        const [from] = points;
        const to = points.at(-1);
        const radial = Math.hypot(to.x, to.z) - Math.hypot(from.x, from.z);
        sum += Math.abs(radial) / Math.hypot(to.x - from.x, to.z - from.z);
        count++;
      }
    return sum / count;
  };
  assert.ok(along(burstStrays) > 0.8);
  assert.ok(along(whirlStrays) < 0.6);
});

test('a burst puts its strokes on the frame as beams, and reduced motion draws none', () => {
  const match = new RaidMatch(['flare', 'abyss', 'longshot', 'jade']);
  for (let i = 0; i < 30; i++) match.step();
  assert.ok(match.cast(0, 1));
  match.step();
  match.step();
  const scene = {
    view: match,
    subtick: 0,
    positions: match.runners,
    height: () => 0,
    camera: {},
    reducedMotion: false,
    roadTick: match.tick,
    groundPointAfter: raidEffectSpace.groundPointAfter,
  };
  const draws = combatStrayDraws(scene);
  assert.ok(draws.length >= 4);
  const { radius } = match.skillRange(0, 1);
  const [caster] = match.runners;
  for (const draw of draws) {
    assert.equal(draw.kind, 'beam');
    assert.equal(draw.ink.blend, 'add');
    assert.ok(draw.width > 0 && draw.width <= burstStrays.width);
    // Around the edge of the hit: near the radius, never deep inside it.
    const distance = Math.hypot(draw.from.x - caster.x, draw.from.z - caster.z);
    assert.ok(distance > radius * 0.6 && distance < radius * 2, `distance ${distance}`);
  }
  assert.deepEqual(combatStrayDraws({ ...scene, reducedMotion: true }), []);
  for (let i = 0; i < burstStrays.lifeTicks + 2; i++) match.step();
  assert.deepEqual(combatStrayDraws({ ...scene, roadTick: match.tick }), []);
});

test('a burst is laid on the road a little ahead of its caster and falls behind with it', async () => {
  const { isSelfBurst, groundPulseCenter, visibleActionEffect } =
    await import('#presentation/combat/action-effects.ts');
  const { raidSkill } = await import('../../src/game/raid/heroes/hero-catalog.ts');
  const { burstLeadTicks } = await import('#content/combat/hero-fx/types.ts');
  /** Where the effect of a skill is drawn `ticks` after its cast, and where it was cast. */
  const centre = (hero, skill, ticks) => {
    const match = new RaidMatch([hero, 'abyss', 'longshot', 'jade']);
    for (let i = 0; i < 30; i++) match.step();
    const [caster] = match.runners;
    caster.rage = 100;
    const rival = match.runners.find(({ team }) => team !== caster.team);
    const aimed = raidSkill(hero, skill).kind === 'pulse' ? undefined : { x: rival.x, z: rival.z };
    assert.ok(match.cast(0, skill, aimed), hero + ' casts');
    const start = { x: caster.x, z: caster.z };
    const castTick = match.tick;
    match.step();
    const cue = match.actions.find((action) => action.slot === 0 && action.skill === skill);
    const effect = visibleActionEffect(match, cue, castTick + ticks);
    assert.ok(effect, hero + ' effect is visible');
    const at = groundPulseCenter(effect, castTick + ticks, raidEffectSpace.groundPointAfter, 30);
    return { cue, at, start };
  };
  const grown = burstLeadTicks;
  // Ahead of Flare at first, on her a moment later, behind her afterwards.
  const early = centre('flare', 1, 0);
  assert.ok(isSelfBurst(early.cue));
  assert.ok(early.at.z > early.start.z);
  const full = centre('flare', 1, grown);
  assert.ok(Math.abs(full.at.z - full.start.z) < 1e-9);
  const late = centre('flare', 1, grown + 6);
  assert.ok(late.at.z < late.start.z);
  // It never leaves its line on the road.
  assert.equal(early.at.x, early.start.x);
  // Frozen ground forms where it was cast, with no lead.
  const froze = centre('froze', 3, 0);
  assert.ok(Math.abs(froze.at.z - froze.start.z) < 1e-9);
  // An aimed field is a place on the ground, not a burst around the caster.
  assert.ok(!isSelfBurst(centre('flare', 3, 0).cue));
});

test('a cast aura winds ribbons around its caster and is gone when its life is over', async () => {
  const { sampleCastAura } = await import('#presentation/combat/cast-aura.ts');
  const { flareFx } = await import('#content/combat/hero-fx/flare.ts');
  const style = flareFx.skills.e.castAura;
  const early = sampleCastAura(style, 9, 2);
  assert.equal(early.length, style.ribbons);
  assert.deepEqual(sampleCastAura(style, 9, 2), early);
  assert.deepEqual(sampleCastAura(style, 9, style.ticks), []);
  assert.deepEqual(sampleCastAura(style, 9, -1), []);
  const spans = [];
  for (const age of [2, 6, 10, 14])
    for (const { points, opacity } of sampleCastAura(style, 9, age)) {
      assert.ok(opacity > 0 && opacity <= style.opacity);
      for (const { x, y, z } of points) {
        // Around the body: within reach of the caster and between the knees and above the head.
        const distance = Math.hypot(x, z);
        assert.ok(distance > 0.5 * style.radius && distance < 1.2 * style.radius);
        assert.ok(y > 0 && y < style.height[1] + 1.2, `height ${y}`);
      }
      const [tail] = points;
      const head = points.at(-1);
      if (age === 10) spans.push(Math.hypot(head.x - tail.x, head.z - tail.z));
    }
  // The ribbons are not copies of one another.
  assert.ok(Math.max(...spans) - Math.min(...spans) > 0.05);
  // A ribbon has turned on between two moments.
  const later = sampleCastAura(style, 9, 6);
  assert.notDeepEqual(later[0].points.at(-1), early[0].points.at(-1));
});

test('Flare E wraps Flare in its cast aura while the cast is fresh', () => {
  const match = new RaidMatch(['flare', 'abyss', 'longshot', 'jade']);
  for (let i = 0; i < 30; i++) match.step();
  const [flare] = match.runners;
  const rival = match.runners.find(({ team }) => team !== flare.team);
  assert.ok(match.cast(0, 2, rival.slot));
  for (let i = 0; i < 4; i++) match.step();
  const scene = {
    view: match,
    subtick: 0,
    positions: match.runners,
    height: () => 0,
    camera: {},
    reducedMotion: false,
    roadTick: match.tick,
    groundPointAfter: raidEffectSpace.groundPointAfter,
  };
  const near = (draw) => Math.hypot(draw.from.x - flare.x, draw.from.z - flare.z) < 1.5;
  const aura = combatStrayDraws(scene).filter(near);
  assert.ok(aura.length >= 12, `beams ${aura.length}`);
  assert.ok(aura.every(({ kind, ink }) => kind === 'beam' && ink.blend === 'add'));
  for (let i = 0; i < 20; i++) match.step();
  assert.equal(combatStrayDraws({ ...scene, roadTick: match.tick }).filter(near).length, 0);
});
