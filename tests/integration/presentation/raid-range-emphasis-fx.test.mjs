import assert from 'node:assert/strict';
import test from 'node:test';
import { arrowRain } from '../../../src/game/heroes/longshot/tuning.ts';
import { NullEngine, Scene } from '@babylonjs/core';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { raidGroundPointAfter } from '#game/raid/movement/runner-motion.ts';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import {
  groundPulseCenter,
  visibleActionEffect,
} from '#presentation/combat/effects/action-effects.ts';
import { firePillarFrame } from '#presentation/combat/effects/area/fire-pillar.ts';
import { sampleFieldPulseWaves } from '#presentation/combat/effects/area/field-pulse.ts';
import { sampleArrowRain } from '#presentation/combat/effects/motion/arrow-rain-pattern.ts';
import { sampleAreaImpactRim } from '#presentation/combat/effects/area/area-impact-rim.ts';
import { sampleHammerImpact } from '#presentation/combat/effects/burst-light.ts';
import { flareFx } from '#content/combat/hero-fx/flare.ts';
import { hammerFx } from '#content/combat/hero-fx/hammer.ts';
import { createCombatEffects } from '../../../src/platform/browser/babylon/effects/combat-effects.ts';
import { combatEffectDraws } from '#presentation/combat/effects/combat-effect-draws.ts';
import { combatSharedDraws } from '#presentation/combat/effects/combat-shared-draws.ts';

function lineup(hero) {
  const match = new RaidMatch([hero, 'theresa', 'flare', 'jade']);
  const [caster, ally, enemy, spare] = match.combatants;
  for (const runner of match.combatants) Object.assign(runner, { basic: 999, rage: 100 });
  Object.assign(caster, { x: 0, z: -10 });
  Object.assign(ally, { x: -7, z: -16 });
  Object.assign(enemy, { x: 30, z: 9 });
  Object.assign(spare, { x: -30, z: 9 });
  return { match, caster, enemy, spare };
}

/** Steps the match, pinning targets before every step, and returns each enemy hit. */
function runHits(match, until, pin) {
  const hits = [];
  while (match.tick < until) {
    pin?.();
    match.step();
    for (const h of match.healthChanges)
      if (h.tick === match.tick && h.from === 0 && h.amount < 0) hits.push(h);
  }
  return hits;
}

function renderers(t) {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const babylon = createCombatEffects(scene, raidEffectSpace);
  let draws = [];
  return {
    scene,
    /**
     * Draw the match in Babylon and as the draw list every other driver shows: the fallback and
     * the shared effects every driver draws.
     */
    draw(match) {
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
      draws = [...combatEffectDraws(frame), ...combatSharedDraws(frame)];
    },
    draws: () => draws,
    /** The drawn rings with the radius of their outer edge. */
    rings: () =>
      draws
        .filter(({ kind }) => kind === 'ring')
        .map((ring) => ({ ...ring, outer: ring.radius + ring.thickness / 2 })),
  };
}

test('Flare R hits the 5 m circle on its damage tick and lights that edge only then', () => {
  for (const [distance, hit] of [
    [4.9, true],
    [5, true],
    [5.1, false],
  ]) {
    const { match, spare } = lineup('flare');
    assert.ok(match.cast(0, 3, { x: 0, z: 0 }));
    const cue = match.actions.at(-1);
    const hits = runHits(match, 30, () => {
      const centre = raidGroundPointAfter(cue.to, match.tick + 1 - cue.tick);
      Object.assign(spare, { x: centre.x + distance, z: centre.z, stunned: 99 });
    });
    assert.deepEqual(
      hits.map((h) => h.tick),
      hit ? [cue.fieldImpactTick] : [],
      `${distance} m`,
    );
  }
  const { match } = lineup('flare');
  assert.ok(match.cast(0, 3, { x: 0, z: 0 }));
  const cue = match.actions.at(-1);
  const style = flareFx.skills.r.firePillar;
  const before = firePillarFrame(cue, cue.fieldImpactTick - 1, 30, false);
  assert.equal(before.curtain.length, 0);
  assert.ok(before.rimOpacity <= style.warning.opacity);
  const strike = firePillarFrame(cue, cue.fieldImpactTick, 30, false);
  assert.equal(strike.rimOpacity, style.strikeRim.opacity);
  assert.equal(strike.curtain.length, style.curtain.count);
  for (const flame of strike.curtain)
    assert.ok(Math.hypot(flame.x, flame.z) <= cue.footprint.radius + 1e-9);
  assert.ok(strike.flames.every((flame) => flame.opacity <= style.flameOpacity));
  // After the flare the rim fades with the fire instead of staying at warning strength.
  const later = firePillarFrame(cue, cue.fieldImpactTick + 15, 30, false);
  assert.ok(later.rimOpacity < before.rimOpacity);
  // Reduced motion keeps a steady warning rim.
  const still = [0, 5, 10].map((t) => firePillarFrame(cue, cue.tick + t, 30, true).rimOpacity);
  assert.equal(new Set(still).size, 1);
});

test('every renderer shows the Flare R rim and curtain on the same road patch', (t) => {
  const view = renderers(t);
  const { match } = lineup('flare');
  assert.ok(match.cast(0, 3, { x: 0, z: 0 }));
  const cue = match.actions.at(-1);
  while (match.tick < cue.fieldImpactTick) match.step();
  view.draw(match);
  const frame = visibleActionEffect(match, cue, match.tick);
  const centre = groundPulseCenter(frame, match.tick, raidGroundPointAfter, 30);
  const pillar = firePillarFrame(cue, match.tick, 30, false);
  const drawnRim = view
    .rings()
    .filter(({ ink }) => ink.color === flareFx.skills.r.firePillar.warning.color);
  assert.equal(drawnRim.length, 1);
  assert.ok(Math.abs(drawnRim[0].outer - 5) < 1e-9);
  assert.ok(Math.abs(drawnRim[0].center.z - centre.z) < 1e-9);
  assert.equal(drawnRim[0].ink.opacity, pillar.rimOpacity);
  // Each tongue and each flame of the curtain is one body of fire.
  const tongues = view
    .draws()
    .filter(
      ({ kind, ink }) => kind === 'sprite' && ink.pattern === 'flame' && ink.blend === 'normal',
    );
  assert.equal(tongues.length, pillar.flames.length + flareFx.skills.r.firePillar.curtain.count);
});

test('Hammer R splashes 3 m around the struck target and every renderer rings that circle', (t) => {
  for (const [distance, hit] of [
    [2.9, true],
    [3, true],
    [3.1, false],
  ]) {
    const { match, enemy, spare } = lineup('hammer');
    Object.assign(enemy, { x: 0, z: -2 });
    assert.ok(match.cast(0, 3, enemy.slot));
    const hits = runHits(match, 60, () => {
      Object.assign(enemy, { x: 0, z: -2, stunned: 99 });
      Object.assign(spare, { x: distance, z: -2, stunned: 99 });
    });
    const direct = hits.find((h) => h.target === enemy.slot);
    const splash = hits.find((h) => h.target === spare.slot);
    assert.ok(direct);
    assert.equal(!!splash, hit, `${distance} m`);
    if (splash) assert.equal(splash.tick, direct.tick);
  }
  const view = renderers(t);
  const { match, enemy } = lineup('hammer');
  Object.assign(enemy, { x: 0, z: -2 });
  assert.ok(match.cast(0, 3, enemy.slot));
  const cue = match.actions.at(-1);
  while (match.tick < 60 && !(cue.motionImpact && cue.motionImpact !== 'pending')) {
    enemy.stunned = 99;
    match.step();
  }
  for (let i = 0; i < 8; i++) match.step();
  view.draw(match);
  const age = match.tick - cue.motionImpact.tick;
  const sample = sampleHammerImpact(age, 30, cue.footprint.radius, false);
  assert.ok(sample.radius <= 3);
  const ringColor = hammerFx.skills.r.hammerImpact.ringColor;
  const drawnRadii = view
    .rings()
    .filter(({ ink }) => ink.color === ringColor)
    .map(({ outer }) => outer)
    .sort((a, b) => a - b);
  assert.equal(drawnRadii.length, 2);
  assert.ok(Math.abs(drawnRadii[0] - sample.innerRadius) < 1e-9);
  assert.ok(Math.abs(drawnRadii[1] - sample.radius) < 1e-9);
  // The shell swells round the struck point with its bands of light tilted round it.
  const shell = view.draws().find(({ kind, surface }) => kind === 'shape' && surface === 'shell');
  assert.ok(Math.abs(shell.size.x - 2 * sample.shellRadius) < 1e-9);
  const bands = view.draws().filter(({ kind, closed }) => kind === 'polyline' && closed);
  assert.equal(bands.length, hammerFx.skills.r.hammerImpact.shellBands.length);
});

test('Longshot W rings each damage pulse at 3 m and every renderer shares the rain layout', (t) => {
  for (const [distance, hit] of [
    [2.9, true],
    [3, true],
    [3.1, false],
  ]) {
    const { match, spare } = lineup('longshot');
    assert.ok(match.cast(0, 1, { x: 0, z: 0 }));
    const cue = match.actions.at(-1);
    const hits = runHits(match, 70, () => {
      const centre = raidGroundPointAfter(cue.to, match.tick + 1 - cue.tick);
      Object.assign(spare, { x: centre.x + distance, z: centre.z, stunned: 99 });
    });
    const pulses = [];
    for (let now = cue.tick; now <= cue.tick + cue.fieldTicks; now++)
      for (const wave of sampleFieldPulseWaves(cue, now, 30, false))
        if (!pulses.includes(wave.pulseTick)) pulses.push(wave.pulseTick);
    assert.deepEqual(
      pulses,
      [0, 1, 2, 3]
        .map((k) => arrowRain.firstPulseTicks + k * arrowRain.intervalTicks)
        .map((k) => cue.tick + k),
    );
    assert.deepEqual(
      hits.map((h) => h.tick),
      hit ? pulses : [],
      `${distance} m`,
    );
  }
  const view = renderers(t);
  const { match } = lineup('longshot');
  assert.ok(match.cast(0, 1, { x: 0, z: 0 }));
  const cue = match.actions.at(-1);
  while (match.tick < cue.tick + 15) match.step();
  view.draw(match);
  const [wave] = sampleFieldPulseWaves(cue, match.tick, 30, false);
  assert.ok(wave.radius < 3);
  const frame = visibleActionEffect(match, cue, match.tick);
  const centre = groundPulseCenter(frame, match.tick, raidGroundPointAfter, 30);
  const drawnWave = view.rings().find(({ outer }) => Math.abs(outer - wave.radius) < 1e-9);
  assert.ok(drawnWave);
  assert.ok(drawnWave.ink.roughness > 0, 'the wave is brushed on');
  assert.ok(Math.abs(drawnWave.center.x - centre.x) < 1e-9);
  assert.ok(Math.abs(drawnWave.center.z - centre.z) < 1e-9);
  const drops = sampleArrowRain(3, frame.age, cue.fieldTicks, cue.id, false, 30);
  const drawnArrows = view.draws().filter(({ shape }) => shape === 'cone');
  assert.equal(drawnArrows.length, drops.length);
  for (const drop of drops) assert.ok(Math.hypot(drop.end.x, drop.end.z) <= 3);
});

test('Flare Q splash rim keeps the flames’ colour and lifetime in both renderers', () => {
  const style = flareFx.skills.q.areaFlames;
  const impact = { skill: 0, radius: 3 };
  const start = sampleAreaImpactRim('flare', impact, 0);
  assert.equal(start.color, style.rim.color);
  assert.equal(start.opacity, style.rim.opacity);
  assert.equal(start.radius, 3);
  assert.ok(sampleAreaImpactRim('flare', impact, style.seconds - 0.01));
  assert.equal(sampleAreaImpactRim('flare', impact, style.seconds), undefined);
});

test('Kaiken E spins once at the end of its dash and hits up to 2.5 m', () => {
  for (const [distance, hit] of [
    [2.4, true],
    [2.5, true],
    [2.6, false],
  ]) {
    const { match, caster, spare } = lineup('kaiken');
    assert.ok(match.cast(0, 2));
    let previous = { x: caster.x, z: caster.z };
    const hits = runHits(match, 50, () => {
      const step = { x: caster.x - previous.x, z: caster.z - previous.z };
      previous = { x: caster.x, z: caster.z };
      Object.assign(spare, { x: caster.x + step.x + distance, z: caster.z + step.z, stunned: 99 });
    });
    const spin = match.actions.find((a) => a.fx === 'fullMoon' && a.phase === 'spin');
    assert.equal(spin.footprint.radius, 2.5);
    assert.deepEqual(
      hits.map((h) => h.tick),
      hit ? [spin.tick] : [],
      `${distance} m`,
    );
  }
});

test('Vallet Q hits only its chosen target inside 10 m', () => {
  const { match, enemy, spare } = lineup('vallet');
  Object.assign(enemy, { x: 0, z: -2 });
  assert.ok(match.cast(0, 0, enemy.slot));
  const hits = runHits(match, 40, () => {
    Object.assign(enemy, { x: 0, z: -2, stunned: 99 });
    Object.assign(spare, { x: 1, z: -2, stunned: 99 });
  });
  assert.deepEqual(
    hits.map((h) => h.target),
    [enemy.slot],
  );
  for (const [distance, accepted] of [
    [9.9, true],
    [10.1, false],
  ]) {
    const range = lineup('vallet');
    Object.assign(range.enemy, { x: 0, z: -10 + distance });
    assert.equal(!!range.match.cast(0, 0, range.enemy.slot), accepted);
  }
});
