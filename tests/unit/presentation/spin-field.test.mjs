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

test('the light spreads out from the feet', () => {
  assert.ok(sample(0).ground.diameter <= 8 * 0.2, 'it starts by the body');
  assert.ok(sample(1).ground.diameter < sample(2).ground.diameter);
});

test('cuts curl out of the body to their reach', () => {
  const { fromInReach, reachInRadii } = style.slashes;
  // Each beat's first cut is being drawn in a tick after its hit: its tip is still near the body.
  const first = sample(16).slashes.find(({ beat }) => beat === 60);
  const flat = (point) => Math.hypot(point.ahead, point.right);
  const tip = first.layers[0].points.at(-1);
  assert.ok(flat(tip) < 4 * reachInRadii[1] * 0.7, 'the tip has not reached the edge yet');
  // A whole cut runs from near the body at its start to its reach at its leading end.
  let whole = 0;
  for (let elapsed = 15; elapsed < 30; elapsed++)
    for (const { layers } of sample(elapsed).slashes) {
      const { points } = layers[0];
      const [start, end] = [points[0], points.at(-1)];
      if (start.along > 0.05 || end.along < 0.95) continue;
      whole++;
      assert.ok(flat(start) <= 4 * fromInReach + 1e-9);
      assert.ok(flat(end) > flat(start) * 3);
    }
  assert.ok(whole > 0);
});

test('a flash bursts out of the body on every beat, the first with the cast', () => {
  const beats = (elapsed) => sample(elapsed).flashes.map(({ beat }) => beat);
  assert.deepEqual(beats(0), [75]);
  assert.ok(sample(0).flashes[0].burst.flash, 'the flash opens with the cast');
  for (const hit of [15, 30, 45, 60]) assert.ok(beats(hit + 1).includes(75 - hit));
  // Between beats it has gone out.
  assert.deepEqual(beats(12), []);
});

test('the cuts keep their time at any tick rate', () => {
  const at60 = sampleSpinField(style, spin(46, 150, 30), { subtick: 0, tickRate: 60, seed: 5 });
  assert.deepEqual(at60, sample(23));
});

test('with reduced motion the light stands at the radius and nothing is scribbled', () => {
  const still = sample(0, { reducedMotion: true });
  assert.equal(still.ground.diameter, 8);
  assert.deepEqual(still.slashes, []);
  assert.deepEqual(still.flashes, []);
  assert.deepEqual(sample(23, { reducedMotion: true }).slashes, []);
});

test('only a spin whose skill lays a field has one', () => {
  const kaiken = { slot: 0, hero: 'kaiken', tickRate: 30, spin: { ...spin(10), skill: 3 } };
  assert.equal(spinFieldOf(kaiken, 100, 0, false).ground.diameter, 8);
  const hammer = { ...kaiken, hero: 'hammer', spin: { ...spin(10), skill: 2 } };
  assert.equal(spinFieldOf(hammer, 100, 0, false), undefined);
  assert.equal(spinFieldOf({ ...kaiken, spin: null }, 100, 0, false), undefined);
});
