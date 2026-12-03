import assert from 'node:assert/strict';
import test from 'node:test';
import { NullEngine, Scene } from '@babylonjs/core';
import { PerspectiveCamera, Scene as ThreeScene } from 'three';
import { RaidMatch } from '../../src/game/raid/raid-match.ts';
import { raidGroundPointAfter } from '#game/raid/movement/runner-motion.ts';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import { groundPulseCenter, visibleActionEffect } from '#presentation/combat/action-effects.ts';
import { firePillarFrame } from '#presentation/combat/fire-pillar.ts';
import { sampleFieldPulseWaves } from '#presentation/combat/field-pulse.ts';
import { sampleArrowRain } from '#presentation/combat/arrow-rain-pattern.ts';
import { sampleAreaImpactRim } from '#presentation/combat/area-impact-rim.ts';
import { sampleHammerImpact } from '#presentation/combat/burst-light.ts';
import { flareFx } from '#content/combat/hero-fx/flare.ts';
import { hammerFx } from '#content/combat/hero-fx/hammer.ts';
import { createCombatEffects } from '../../src/platform/browser/babylon/effects/combat-effects.ts';
import { createCombatEffects as createThreeEffects } from '../../src/platform/browser/three/combat/effects.ts';
import { threeX } from '../../src/platform/browser/three/game-coordinates.ts';

function lineup(hero) {
  const match = new RaidMatch([hero, 'theresa', 'flare', 'jade']);
  const [caster, ally, enemy, spare] = match.runners;
  for (const runner of match.runners) Object.assign(runner, { basic: 999, rage: 100 });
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
  const controller = new AbortController();
  t.after(() => {
    engine.dispose();
    controller.abort();
  });
  const scene = new Scene(engine);
  const babylon = createCombatEffects(scene, raidEffectSpace);
  const threeScene = new ThreeScene();
  const three = createThreeEffects(
    threeScene,
    controller.signal,
    raidEffectSpace.homing,
    raidGroundPointAfter,
  );
  const camera = new PerspectiveCamera();
  return {
    scene,
    threeScene,
    draw(match) {
      babylon(match, 0);
      three(
        match,
        0,
        match.runners.map((r) => ({ x: r.x, z: r.z })),
        () => 0,
        camera,
        false,
      );
    },
    threeRings: () =>
      threeScene.children.filter((m) => m.visible && m.geometry?.type === 'RingGeometry'),
  };
}

test('Flare R hits the 10 m circle on its damage tick and lights that edge only then', () => {
  for (const [distance, hit] of [
    [9.9, true],
    [10, true],
    [10.1, false],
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

test('Babylon and Three draw the same Flare R rim and curtain on the same road patch', (t) => {
  const view = renderers(t);
  const { match } = lineup('flare');
  assert.ok(match.cast(0, 3, { x: 0, z: 0 }));
  const cue = match.actions.at(-1);
  while (match.tick < cue.fieldImpactTick) match.step();
  view.draw(match);
  const frame = visibleActionEffect(match, cue, match.tick);
  const centre = groundPulseCenter(frame, match.tick, raidGroundPointAfter, 30);
  const rim = view.scene.getMeshByName('fire pillar footprint');
  assert.ok(rim.isEnabled());
  assert.equal(rim.scaling.x, 10);
  assert.ok(Math.abs(rim.position.z - centre.z) < 1e-9);
  const threeRim = view
    .threeRings()
    .find(
      (m) => '#' + m.material.color.getHexString() === flareFx.skills.r.firePillar.warning.color,
    );
  assert.equal(threeRim.scale.x, 10);
  assert.ok(Math.abs(threeRim.position.z - centre.z) < 1e-9);
  assert.equal(threeRim.material.opacity, rim.visibility);
  const curtain = view.scene.meshes.filter(
    (m) => m.name === 'fire pillar curtain' && m.isEnabled(),
  );
  assert.equal(curtain.length, flareFx.skills.r.firePillar.curtain.count);
});

test('Hammer R splashes 6 m around the struck target and both renderers ring that circle', (t) => {
  for (const [distance, hit] of [
    [5.9, true],
    [6, true],
    [6.1, false],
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
  const outer = view.scene.getMeshByName('Hammer impact outer ring');
  assert.ok(Math.abs(outer.scaling.x - sample.radius) < 1e-9);
  assert.ok(sample.radius <= 6);
  const ringColor = hammerFx.skills.r.hammerImpact.ringColor;
  const threeRadii = view
    .threeRings()
    .filter((m) => '#' + m.material.color.getHexString() === ringColor)
    .map((m) => m.scale.x)
    .sort((a, b) => a - b);
  assert.deepEqual(threeRadii, [sample.innerRadius, sample.radius]);
});

test('Longshot W rings each damage pulse at 6 m and both renderers share the rain layout', (t) => {
  for (const [distance, hit] of [
    [5.9, true],
    [6, true],
    [6.1, false],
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
      [15, 30, 45, 60].map((k) => cue.tick + k),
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
  assert.ok(wave.radius < 6);
  const frame = visibleActionEffect(match, cue, match.tick);
  const centre = groundPulseCenter(frame, match.tick, raidGroundPointAfter, 30);
  const babylonWave = view.scene.getMeshByName('field pulse wave');
  assert.ok(babylonWave.isEnabled());
  assert.ok(Math.abs(babylonWave.scaling.x - wave.radius) < 1e-9);
  assert.ok(Math.abs(babylonWave.position.z - centre.z) < 1e-9);
  const threeWave = view.threeRings().find((m) => Math.abs(m.scale.x - wave.radius) < 1e-9);
  assert.ok(threeWave);
  assert.ok(Math.abs(threeWave.position.x - threeX(centre.x)) < 1e-9);
  assert.ok(Math.abs(threeWave.position.z - centre.z) < 1e-9);
  const drops = sampleArrowRain(6, frame.age, cue.fieldTicks, cue.id, false, 30);
  const babylonArrows = view.scene.meshes.filter(
    (m) => m.name === 'falling arrow' && m.isEnabled(),
  );
  const threeArrows = view.threeScene.children.filter(
    (m) => m.visible && m.geometry?.type === 'ConeGeometry',
  );
  assert.equal(babylonArrows.length, drops.length);
  assert.equal(threeArrows.length, drops.length);
  for (const drop of drops) assert.ok(Math.hypot(drop.end.x, drop.end.z) <= 6);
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

test('Kaiken E spins once at the end of its dash and hits up to 5 m', () => {
  for (const [distance, hit] of [
    [4.9, true],
    [5, true],
    [5.1, false],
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
    assert.equal(spin.footprint.radius, 5);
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
