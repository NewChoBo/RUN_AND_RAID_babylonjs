import assert from 'node:assert/strict';
import { hammerFx } from '#content/combat/hero-fx/hammer.ts';
import test from 'node:test';
import { PerspectiveCamera, Scene } from 'three';
import { HeroPractice } from '#game/survivors/hero-practice.ts';
import { hammerTuning } from '#game/heroes/hammer/tuning.ts';
import { scatter } from '#game/heroes/longshot/tuning.ts';
import { createCombatEffects } from '../../src/platform/browser/three/combat/effects.ts';
import { aimFlight, aimGuideStyle } from '#presentation/combat/aim-guide.ts';

const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };

test('Three draws the hammer slam footprint on the combat contact tick', () => {
  const practice = new HeroPractice('hammer');
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  camera.position.set(0, 11, -8);
  camera.lookAt(0, 0, 0);
  const controller = new AbortController();
  const draw = createCombatEffects(scene, controller.signal);
  const frame = () =>
    draw(practice.combatView, 0, [practice.position], () => practice.height, camera, false);
  const circles = () =>
    scene.children.filter((mesh) => mesh.visible && mesh.geometry.type === 'RingGeometry');
  practice.step({ ...idle, skill: 'q' });
  const release = practice.action.releaseTick;
  while (practice.tick < release) {
    frame();
    assert.equal(circles().length, 0);
    practice.step(idle);
  }
  frame();
  // The shared ground pulse starts on the contact tick and spreads out to the hit radius.
  assert.ok(circles().length > 0);
  assert.ok(circles().every((mesh) => mesh.scale.x < hammerTuning.q.radiusMetres));
  assert.ok(
    practice.match.healthChanges.some(({ target, tick }) => target === 1 && tick === release),
  );
  while (practice.tick < release + hammerFx.skills.q.groundPulse.expandTicks) practice.step(idle);
  frame();
  assert.ok(circles().some((mesh) => mesh.scale.x === hammerTuning.q.radiusMetres));
  assert.ok(circles().every((mesh) => mesh.scale.x <= hammerTuning.q.radiusMetres));
  controller.abort();
});

test('the shared aim guide keeps Longshot projectile spread and Hammer landing radius', () => {
  const longshot = new HeroPractice('longshot');
  const direction = longshot.previewSkill(0, { x: 0, z: 4 });
  assert.equal(aimGuideStyle(direction).extent, null);
  assert.deepEqual(aimFlight(direction), {
    angles: scatter.angles,
    distance: scatter.reach,
    sector: true,
    yaw: 0,
  });

  const hammer = new HeroPractice('hammer');
  const leap = hammer.previewSkill(1, { x: 0, z: 4 });
  assert.equal(aimGuideStyle(leap).footprint.radius, hammerTuning.w.radiusMetres);
  assert.deepEqual(aimGuideStyle(leap).landing, leap.landingImpact);
});
