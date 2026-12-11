import assert from 'node:assert/strict';
import test from 'node:test';
import { NullEngine, Scene } from '@babylonjs/core';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { raidGroundPointAfter } from '#game/raid/movement/runner-motion.ts';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import {
  groundPulseLight,
  visibleActionEffect,
} from '#presentation/combat/effects/action-effects.ts';
import {
  airArrowPath,
  sampleAirVolleyArrow,
} from '#presentation/combat/effects/motion/air-volley.ts';
import { combatAccentDraws } from '#presentation/combat/effects/combat-accent-draws.ts';
import { sampleAreaImpactRim } from '#presentation/combat/effects/area/area-impact-rim.ts';
import { hammerFx } from '#content/combat/hero-fx/hammer.ts';
import { flareFx } from '#content/combat/hero-fx/flare.ts';
import { longshotFx } from '#content/combat/hero-fx/longshot.ts';
import { rollingShot } from '#game/heroes/longshot/tuning.ts';
import { attackTiming } from '#content/combat/attack-timing.ts';
import { createCombatEffects } from '../../../src/platform/browser/babylon/effects/combat-effects.ts';
import { combatEffectDraws } from '#presentation/combat/effects/combat-effect-draws.ts';

function lineup(hero) {
  const match = new RaidMatch([hero, 'theresa', 'flare', 'jade']);
  const [caster, ally, enemy, spare] = match.combatants;
  for (const runner of match.combatants) runner.basic = 999;
  Object.assign(caster, { x: 0, z: -3 });
  Object.assign(ally, { x: -7, z: -7 });
  Object.assign(enemy, { x: 9, z: 9 });
  Object.assign(spare, { x: -9, z: 9 });
  return { match, caster, enemy, spare };
}

const frameAt = (match, cue, now = match.tick) => visibleActionEffect(match, cue, now);

test('Hammer Q lights its ring on the damage tick and stops at the 3 m hit radius', () => {
  for (const [distance, hit] of [
    [2.9, true],
    [3, true],
    [3.1, false],
  ]) {
    const { match, caster, enemy } = lineup('hammer');
    assert.ok(match.cast(0, 0));
    const cue = match.actions.at(-1);
    let previous = caster.z;
    while (match.tick < cue.tick + attackTiming.hammer.slamContact - 1) {
      previous = caster.z;
      match.step();
    }
    assert.equal(frameAt(match, cue), undefined);
    // The slam circle is centred where the runner stands on the contact tick. Runners keep
    // moving with the formation, so place the target beside that predicted point.
    const predicted = { x: caster.x, z: 2 * caster.z - previous };
    Object.assign(enemy, { x: predicted.x + distance, z: predicted.z, stunned: 60 });
    match.step();
    const origin = cue.impactOrigin;
    const measured = Math.hypot(enemy.x - origin.x, enemy.z - origin.z);
    assert.ok(Math.abs(measured - distance) < 0.01, `${distance} m measured ${measured}`);
    const damage = match.healthChanges.filter((h) => h.target === enemy.slot && h.skill === 0);
    assert.equal(damage.length, hit ? 1 : 0, `${distance} m`);
    if (hit) assert.equal(damage[0].tick, match.tick);
    const first = frameAt(match, cue);
    assert.equal(first.age, 0);
    const start = groundPulseLight(first, false, 30);
    assert.ok(start.flash.opacity > 0.9);
    assert.ok(start.rings.every((ring) => ring.radius < 3));
    assert.equal(start.cracks, undefined);
    const style = hammerFx.skills.q.groundPulse;
    for (let age = 1; age < 24; age++) {
      const sample = groundPulseLight({ ...first, age }, false, 30);
      for (const ring of sample.rings) assert.ok(ring.radius <= 3 + 1e-9);
      if (age >= style.expandTicks) assert.equal(sample.rings[0].radius, 3);
      // The white core goes out before the blue edge.
      if (age >= style.rings[1].fadeTicks) {
        assert.equal(sample.rings[1].opacity, 0);
        assert.ok(sample.rings[0].opacity > 0);
      }
      if (age >= style.cracks.delayTicks) assert.ok(sample.cracks.opacity > 0);
    }
    // The ring, haze and cracks never add another hit while they are on screen.
    const seen = new Set(damage.map((h) => h.tick));
    while (match.tick < cue.tick + 40) {
      match.step();
      for (const h of match.healthChanges)
        if (h.target === enemy.slot && h.skill === 0) seen.add(h.tick);
    }
    assert.equal(seen.size, hit ? 1 : 0);
  }
});

test('Hammer W lands its white-gold rim on the actual landing point and damage tick', () => {
  const { match, caster, enemy } = lineup('hammer');
  assert.ok(match.cast(0, 1, { x: 0, z: 2 }));
  let cue;
  while (!cue && match.tick < 40) {
    // Keep the target inside the landing circle as the road carries the aimed patch back.
    Object.assign(enemy, { x: 1.5, z: caster.z + 1 });
    match.step();
    cue = match.actions.find((action) => action.fx === 'hammerLeap' && action.phase === 'ground');
  }
  assert.ok(cue);
  assert.equal(cue.motionImpact.tick, match.tick);
  assert.deepEqual(cue.motionImpact.point, { x: caster.x, z: caster.z });
  assert.deepEqual(cue.to, cue.motionImpact.point);
  const hits = match.healthChanges.filter((h) => h.target === enemy.slot && h.skill === 1);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].tick, cue.motionImpact.tick);
  const frame = frameAt(match, cue);
  assert.equal(frame.age, 0);
  const start = groundPulseLight(frame, false, 30);
  assert.ok(start.flash);
  assert.equal(start.streaks.length, hammerFx.skills.w.groundPulse.rimStreaks.count);
  const later = groundPulseLight({ ...frame, age: 6 }, false, 30);
  assert.equal(later.rings[0].radius, 2.5);
  // Upright lights shorten before the thin rim goes out.
  assert.ok(Math.max(...later.streaks.map((s) => s.height)) < 1.6 * 0.5);
  assert.ok(later.rings[1].opacity > 0.6);
  assert.ok(groundPulseLight({ ...frame, age: 12 }, false, 30).streaks.length === 0);
  assert.ok(groundPulseLight({ ...frame, age: 12 }, false, 30).rings[1].opacity > 0);
});

test('Hammer E draws the actual pulse boundary as he moves and stops recording it on cancel', () => {
  const { match, caster, enemy, spare } = lineup('hammer');
  assert.ok(match.cast(0, 2));
  const { radius, interval } = caster.spin;
  const stepToPulse = (x) => {
    caster.x = x;
    for (let remaining = interval; remaining > 0; remaining--) {
      Object.assign(enemy, { x: x + radius - 0.05, z: caster.z, stunned: 60 });
      Object.assign(spare, { x: x - radius - 0.05, z: caster.z, stunned: 60 });
      match.step();
    }
    const pulse = match.areaImpacts.at(-1);
    assert.equal(pulse.tick, match.tick);
    assert.deepEqual({ x: pulse.x, z: pulse.z }, { x: caster.x, z: caster.z });
    assert.equal(sampleAreaImpactRim('hammer', pulse, 0).radius, radius);
    assert.deepEqual(
      match.healthChanges
        .filter((hit) => hit.tick === pulse.tick && hit.skill === 2)
        .map((hit) => hit.target),
      [enemy.slot],
    );
  };
  assert.equal(match.areaImpacts.length, 0);
  stepToPulse(0);
  stepToPulse(1);
  assert.ok(match.cast(0, 2));
  assert.equal(match.areaImpacts.length, 0);
  for (let i = 0; i < interval; i++) match.step();
  assert.ok(match.areaImpacts.every((pulse) => pulse.tick <= interval * 2));
  assert.ok(match.healthChanges.every((hit) => hit.skill !== 2 || hit.tick <= interval * 2));
});

test('Rolling Shot splashes each arrow on its damage tick and leaves the beam behind', () => {
  const { match } = lineup('longshot');
  assert.ok(match.cast(0, 2));
  const shots = new Map();
  const impacts = [];
  while (match.tick < 60) {
    match.step();
    for (const shot of match.combatants[0].heroView.airArrows ?? []) shots.set(shot.tick, shot);
    for (const impact of match.areaImpacts)
      if (!impacts.some((seen) => seen.tick === impact.tick)) impacts.push(impact);
  }
  assert.equal(shots.size, rollingShot.volleyFrames.length);
  assert.deepEqual(
    impacts.map((impact) => impact.tick),
    [...shots.keys()].map((tick) => tick + rollingShot.arrowFlightTicks),
  );
  const style = longshotFx.skills.e.airVolley;
  const flight = rollingShot.arrowFlightTicks;
  const shot = [...shots.values()][0];
  const at = (age, reduced = false) =>
    sampleAirVolleyArrow(
      style,
      age,
      airArrowPath(shot, age, shot.tick + age, raidGroundPointAfter, 30),
      reduced,
    );
  assert.equal(at(flight - 1).blades.length, 0);
  const landing = at(flight);
  assert.equal(landing.blades.length, style.splay.blades);
  assert.ok(landing.glow.opacity > 0);
  // The splash stands on the road patch the arrow hit, which is the recorded damage centre.
  const impact = impacts[0];
  assert.equal(sampleAreaImpactRim('longshot', impact, 0).radius, rollingShot.radius);
  assert.ok(
    Math.abs(landing.glow.z - impact.z) < 1e-9 && Math.abs(landing.glow.x - impact.x) < 1e-9,
  );
  assert.ok(Math.abs(landing.arrow.y - 0.06) < 1e-9);
  assert.ok(at(flight + style.beam.lingerTicks - 1).beam.length > 0);
  // The beam goes out with the planted arrow; nothing of this shot is left after that.
  assert.equal(at(flight + style.beam.lingerTicks), undefined);
  assert.equal(at(flight, true).blades.length, 0);
});

test('Rolling Shot checks both sides of the first arrow’s 1.5 m splash from its landing point', () => {
  const { match, enemy, spare } = lineup('longshot');
  assert.ok(match.cast(0, 2));
  while (!match.combatants[0].heroView.airArrows?.length && match.tick < 30) match.step();
  const shot = match.combatants[0].heroView.airArrows?.[0];
  assert.ok(shot);
  const center = raidGroundPointAfter(shot, rollingShot.arrowFlightTicks, 30);
  const damageTick = shot.tick + rollingShot.arrowFlightTicks;
  while (match.tick < damageTick - 1) match.step();
  Object.assign(enemy, { x: center.x + 1.45, z: center.z, stunned: 60 });
  Object.assign(spare, { x: center.x - 1.55, z: center.z, stunned: 60 });
  match.step();
  const impact = match.areaImpacts.at(-1);
  assert.deepEqual({ x: impact.x, z: impact.z }, center);
  assert.equal(impact.tick, damageTick);
  assert.equal(sampleAreaImpactRim('longshot', impact, 0).radius, 1.5);
  assert.deepEqual(
    match.healthChanges
      .filter((hit) => hit.tick === damageTick && hit.skill === 2)
      .map((hit) => hit.target),
    [enemy.slot],
  );
});

test('Flare W blast hits once and its outer fire rim reaches the damage boundary', () => {
  const { match, caster, enemy } = lineup('flare');
  Object.assign(enemy, { x: caster.x + 2.9, z: caster.z });
  assert.ok(match.cast(0, 1));
  const cue = match.actions.at(-1);
  const hits = () => match.healthChanges.filter((h) => h.target === enemy.slot && h.skill === 1);
  match.step();
  assert.equal(hits().length, 1);
  assert.equal(hits()[0].tick, cue.tick + 1);
  const frame = frameAt(match, cue);
  const style = flareFx.skills.w.groundPulse;
  const full = groundPulseLight({ ...frame, age: style.expandTicks }, false, 30);
  assert.equal(full.diameter, 6);
  assert.equal(Math.max(...full.rings.map((ring) => ring.radius)), 3);
  assert.ok(Math.abs(full.dome.radius - 3 * style.dome.radiusScale) < 1e-9);
  assert.equal(
    groundPulseLight({ ...frame, age: style.dome.lifeTicks }, false, 30).dome,
    undefined,
  );
  assert.ok(groundPulseLight({ ...frame, age: style.dome.lifeTicks }, false, 30).opacity > 0);
  assert.equal(groundPulseLight({ ...frame, age: style.lightTicks }, false, 30).opacity, 0);
  while (match.tick < cue.tick + 30) match.step();
  assert.equal(hits().length, 1);
});

test('Flare W damages the inner target but misses an opponent outside the 3 m fire rim', () => {
  const { match, caster, enemy, spare } = lineup('flare');
  Object.assign(enemy, { x: caster.x + 2.95, z: caster.z, stunned: 60 });
  Object.assign(spare, { x: caster.x - 3.05, z: caster.z, stunned: 60 });
  assert.ok(match.cast(0, 1));
  match.step();
  assert.deepEqual(
    match.healthChanges.filter((event) => event.skill === 1).map((event) => event.target),
    [enemy.slot],
  );
});

test('Babylon and the shared draw list show the same hammer ground pulse layers', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const babylon = createCombatEffects(scene, raidEffectSpace);
  let draws = [];
  let accents = [];
  const { match, caster } = lineup('hammer');
  assert.ok(match.cast(0, 0));
  const cue = match.actions.at(-1);
  while (match.tick < cue.tick + attackTiming.hammer.slamContact) match.step();
  const origin = cue.impactOrigin;
  const drawBoth = () => {
    babylon(match, 0);
    const frame = {
      view: match,
      subtick: 0,
      positions: match.combatants.map((r) => ({ x: r.x, z: r.z })),
      height: () => 0,
      camera: { eye: { x: 0, y: 10, z: -10 }, look: { x: 0, y: 0, z: 0 } },
      reducedMotion: false,
      homing: raidEffectSpace.homing,
      groundPointAfter: raidGroundPointAfter,
    };
    accents = combatAccentDraws(frame);
    draws = combatEffectDraws(frame);
  };
  drawBoth();
  const flash = scene.meshes.find((m) => m.name === 'ground pulse flash' && m.isEnabled());
  assert.ok(flash);
  assert.ok(Math.abs(flash.position.x - origin.x) < 1e-6);
  const rings = scene.meshes.filter((m) => m.name === 'ground pulse ring' && m.isEnabled());
  assert.deepEqual(rings.map((m) => m.material.emissiveColor.toHexString()).sort(), [
    '#5E9FF2',
    '#F3F9FF',
  ]);
  const drawnRings = draws.filter(({ kind }) => kind === 'ring');
  assert.deepEqual(drawnRings.map(({ ink }) => ink.color.toLowerCase()).sort(), [
    '#5e9ff2',
    '#f3f9ff',
  ]);
  assert.ok(drawnRings.every(({ center }) => Math.abs(center.x - origin.x) < 1e-6));
  // After the delay both show cracks on the road patch the hammer hit.
  while (match.tick < cue.tick + attackTiming.hammer.slamContact + 6) match.step();
  drawBoth();
  const road = raidGroundPointAfter(origin, 6);
  // The cracks are lines every renderer draws: they start beside that patch's centre and run out
  // to the crack radius.
  const fromCentre = accents
    .filter(({ kind, offsets }) => kind === 'polyline' && offsets)
    .flatMap(({ points }) => points.map(({ x, z }) => Math.hypot(x - road.x, z - road.z)));
  assert.ok(fromCentre.length > 0);
  assert.ok(Math.min(...fromCentre) < 0.03 * Math.max(...fromCentre));
  const reach = cue.footprint.radius * hammerFx.skills.q.groundPulse.cracks.radiusScale;
  assert.ok(Math.max(...fromCentre) < reach);
  void caster;
});

test('Both renderers take the area-hit rim from one shared sample', () => {
  const volley = longshotFx.skills.e.airVolley.rim;
  const arrowImpact = { skill: 2, radius: rollingShot.radius };
  const flareImpact = { skill: 0, radius: 3 };
  const rim = sampleAreaImpactRim('longshot', arrowImpact, 0.1);
  assert.equal(rim.color, volley.color);
  // The rim holds its full strength for the first third of its life, then fades out.
  assert.equal(
    sampleAreaImpactRim('longshot', arrowImpact, volley.seconds / 3).opacity,
    volley.opacity,
  );
  const late = (2 * volley.seconds) / 3;
  assert.ok(
    Math.abs(sampleAreaImpactRim('longshot', arrowImpact, late).opacity - volley.opacity / 2) <
      1e-9,
  );
  assert.ok(rim.opacity <= volley.opacity);
  assert.equal(sampleAreaImpactRim('longshot', arrowImpact, volley.seconds), undefined);
  // A skill without its own rim keeps the previous default strength and duration.
  const plainImpact = { skill: 2, radius: 4 };
  assert.equal(sampleAreaImpactRim('abyss', plainImpact, 0).opacity, 0.65);
  assert.equal(sampleAreaImpactRim('abyss', plainImpact, 0).radius, 4);
  assert.equal(sampleAreaImpactRim('abyss', plainImpact, 0.3), undefined);
  // Flare Q's splash rim lasts as long as its flames, as Babylon already drew it.
  assert.equal(sampleAreaImpactRim('flare', flareImpact, 0).opacity, 0.4);
  assert.equal(sampleAreaImpactRim('flare', flareImpact, 0).radius, 3);
});
