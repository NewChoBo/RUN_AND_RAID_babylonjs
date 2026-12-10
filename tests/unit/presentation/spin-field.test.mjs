import assert from 'node:assert/strict';
import test from 'node:test';
import { kaikenFx } from '#content/combat/hero-fx/kaiken.ts';
import { sampleSpinField, spinFieldOf } from '#presentation/combat/effects/area/spin-field.ts';

const style = kaikenFx.skills.r.spinField;
const spin = (elapsed, duration = 75, interval = 15) => ({
  duration,
  remaining: duration - elapsed,
  interval,
  radius: 4,
});
const sample = (elapsed, options = {}) =>
  sampleSpinField(style, spin(elapsed), { subtick: 0, tickRate: 30, seed: 5, ...options });

test('the light on the ground reaches the radius of the spin, stays and goes with it', () => {
  const { ground } = style;
  assert.ok(Math.abs(sample(0).ground.diameter - 8 * ground.startScale) < 1e-9);
  assert.equal(sample(ground.growTicks).ground.diameter, 8);
  assert.equal(sample(40).ground.diameter, 8);
  assert.equal(sample(40).ground.opacity, ground.opacity);
  assert.ok(sample(75 - ground.fadeTicks / 2).ground.opacity < ground.opacity);
  assert.equal(sample(75), undefined);
});

test('cuts are scribbled on every beat of the hits, each its own way', () => {
  const facings = (elapsed) => sample(elapsed).slashes.map(({ facing }) => facing);
  // A beat starts with its hit: its first cut is drawn in from that tick, the rest follow.
  const ofBeat = (elapsed, hit) =>
    sample(elapsed).slashes.filter(({ beat }) => beat === 75 - hit).length;
  for (const hit of [0, 15, 30, 45, 60]) {
    assert.ok(ofBeat(hit + 1, hit) >= 1, `a cut lands with the hit at ${hit}`);
    assert.ok(ofBeat(hit + 1, hit) < ofBeat(hit + 8, hit), `more follow the hit at ${hit}`);
  }
  // The cuts of a beat face many ways, not one.
  const ways = facings(23).map((angle) => Math.round(Math.cos(angle) * 2));
  assert.ok(new Set(ways).size >= 2);
  // Each beat has its own cuts, and the same moment draws the same ones.
  assert.notDeepEqual(facings(17), facings(32));
  assert.deepEqual(sample(23), sample(23));
  // Cuts stay within the reach of the spin.
  for (const { layers } of sample(23).slashes)
    for (const { points } of layers)
      for (const { ahead, right } of points) assert.ok(Math.hypot(ahead, right) <= 4 * 1.25);
});

test('the cuts keep their time at any tick rate', () => {
  const at60 = sampleSpinField(style, spin(46, 150, 30), { subtick: 0, tickRate: 60, seed: 5 });
  assert.deepEqual(at60, sample(23));
});

test('with reduced motion the light stands at the radius and nothing is scribbled', () => {
  const still = sample(0, { reducedMotion: true });
  assert.equal(still.ground.diameter, 8);
  assert.deepEqual(still.slashes, []);
  assert.deepEqual(sample(23, { reducedMotion: true }).slashes, []);
});

test('only a spin whose skill lays a field has one', () => {
  const kaiken = { slot: 0, hero: 'kaiken', tickRate: 30, spin: { ...spin(10), skill: 3 } };
  assert.equal(spinFieldOf(kaiken, 100, 0, false).ground.diameter, 8);
  const hammer = { ...kaiken, hero: 'hammer', spin: { ...spin(10), skill: 2 } };
  assert.equal(spinFieldOf(hammer, 100, 0, false), undefined);
  assert.equal(spinFieldOf({ ...kaiken, spin: null }, 100, 0, false), undefined);
});
