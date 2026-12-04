import assert from 'node:assert/strict';
import { hammerFx } from '#content/combat/hero-fx/hammer.ts';
import test from 'node:test';
import { Scene, Vector3 } from 'three';
import { HeroPractice } from '#game/survivors/hero-practice.ts';
import { combatLeapHeight } from '#game/combat/combatant-height.ts';
import { hammerTuning } from '#game/heroes/hammer/tuning.ts';
import { scatter } from '#game/heroes/longshot/tuning.ts';
import { createAimGuide } from '../../src/platform/browser/three/combat/aim-guide.ts';
import { combatEffectDraws } from '#presentation/combat/combat-effect-draws.ts';
import { aimFlight, aimGuideStyle } from '#presentation/combat/aim-guide.ts';

const idle = { move: { x: 0, z: 0 }, jump: false, auto: false, shoot: false };

test('the hammer slam footprint is drawn on the combat contact tick', () => {
  const practice = new HeroPractice('hammer');
  const circles = () =>
    combatEffectDraws({
      view: practice.combatView,
      subtick: 0,
      positions: [practice.position],
      height: () => practice.height,
      camera: { eye: { x: 0, y: 11, z: -8 }, look: { x: 0, y: 0, z: 0 } },
      reducedMotion: false,
    })
      .filter(({ kind }) => kind === 'ring')
      .map(({ radius, thickness }) => radius + thickness / 2);
  const reach = hammerTuning.q.radiusMetres;
  practice.step({ ...idle, skill: 'q' });
  const release = practice.action.releaseTick;
  while (practice.tick < release) {
    assert.equal(circles().length, 0);
    practice.step(idle);
  }
  // The shared ground pulse starts on the contact tick and spreads out to the hit radius.
  assert.ok(circles().length > 0);
  assert.ok(circles().every((outer) => outer < reach));
  assert.ok(
    practice.match.healthChanges.some(({ target, tick }) => target === 1 && tick === release),
  );
  while (practice.tick < release + hammerFx.skills.q.groundPulse.expandTicks) practice.step(idle);
  assert.ok(circles().some((outer) => Math.abs(outer - reach) < 1e-9));
  assert.ok(circles().every((outer) => outer <= reach + 1e-9));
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
  assert.equal(
    aimGuideStyle(leap).lines[0].length,
    Math.hypot(leap.landingImpact.x - leap.origin.x, leap.landingImpact.z - leap.origin.z),
  );
});

test('Three draws the Hammer leap from the origin to the simulated landing point', (t) => {
  const scene = new Scene();
  const controller = new AbortController();
  t.after(() => controller.abort());
  const draw = createAimGuide(scene, controller.signal);
  const aim = new HeroPractice('hammer').previewSkill(1, { x: 3, z: 4 });
  draw(aim);
  const arc = scene.children.find((node) => node.isLine && node.visible);
  assert.ok(arc);
  assert.equal(arc.geometry.drawRange.count, 25);
  const vertices = arc.geometry.getAttribute('position');
  const { origin, landingImpact: end } = aim;
  for (const index of [0, 12, 24]) {
    const point = arc.localToWorld(new Vector3().fromBufferAttribute(vertices, index));
    const fraction = index / 24;
    assert.ok(Math.abs(point.x + origin.x + (end.x - origin.x) * fraction) < 1e-6);
    assert.ok(Math.abs(point.y - 0.12 - combatLeapHeight(fraction)) < 1e-6);
    assert.ok(Math.abs(point.z - origin.z - (end.z - origin.z) * fraction) < 1e-6);
  }
  draw(null);
  assert.equal(arc.visible, false);
});

test('Three fills the Longshot sector out to the first and last projectile angles', (t) => {
  const scene = new Scene();
  const controller = new AbortController();
  t.after(() => controller.abort());
  const draw = createAimGuide(scene, controller.signal);
  const aim = new HeroPractice('longshot').previewSkill(0, { x: 3, z: 4 });
  draw(aim);
  const sector = scene.children.find((node) => node.isMesh && node.visible);
  assert.ok(sector);
  const outline = scene.children.find((node) => node.isLine && node.visible);
  assert.ok(outline);
  assert.equal(outline.geometry.drawRange.count, 35);
  const vertices = sector.geometry.getAttribute('position');
  assert.equal(vertices.count, 32 * 3);
  const yaw = Math.atan2(aim.point.x - aim.origin.x, aim.point.z - aim.origin.z);
  for (const [index, angle] of [
    [1, scatter.angles[0]],
    [vertices.count - 1, scatter.angles.at(-1)],
  ]) {
    const x = aim.origin.x + Math.sin(yaw + angle) * aim.range;
    const z = aim.origin.z + Math.cos(yaw + angle) * aim.range;
    assert.ok(Math.abs(vertices.getX(index) + x) < 1e-6);
    assert.ok(Math.abs(vertices.getZ(index) - z) < 1e-6);
  }
});
