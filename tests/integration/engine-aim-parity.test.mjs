import assert from 'node:assert/strict';
import test from 'node:test';
import { MeshBuilder, NullEngine, Scene } from '@babylonjs/core';
import { AIM_CONTROLS } from '#content/combat/aim-controls.ts';
import {
  survivalDamageNumberRise,
  survivalPracticeTarget,
} from '#content/survivors/field-assets.ts';
import { RAID_CAMERA, raidCameraPose, raidCameraRig } from '#game/raid/movement/raid-sight.ts';
import { HeroPractice } from '#game/survivors/hero-practice.ts';
import {
  perspectiveViewport,
  visibleProjectedPoint,
} from '@run-and-raid/engine-core/runtime/viewport.ts';
import { groundPointAt, pickGroundAim } from '#presentation/combat/ground-aim.ts';
import { pickActorBox } from '@run-and-raid/engine-core/runtime/pick.ts';
import { createSurvivalAim } from '#presentation/survivors/survival-aim.ts';
import { survivalCameraLens, survivalCameraPose } from '#presentation/survivors/survival-camera.ts';
import { createSurvivalFrames } from '#presentation/survivors/survival-frame.ts';
import { nearestTarget } from '../../src/platform/browser/babylon/aim/target-pick.ts';
import { createSceneCamera as babylonCamera } from '@run-and-raid/engine-driver-babylon/scene-camera.ts';
import { createSceneViewport } from '../../src/platform/browser/babylon/rendering/scene-viewport.ts';
import { createGameViewport } from '@run-and-raid/engine-driver-three/game-coordinates.ts';
import { createSceneCamera as threeCamera } from '@run-and-raid/engine-driver-three/scene-camera.ts';

/**
 * The same camera, cursor and actors must give the same aim point and the same picked target in
 * every renderer. The survival field answers from the shared viewport for all of them; the
 * engine cameras here prove that what each one draws agrees with those answers.
 * Whether a native camera really applies the pose is checked on screen, not in this file.
 * docs/architecture/ENGINE-ROADMAP.md
 */
const hero = { foot: 0, head: 2.28, halfWidth: 0.45, halfDepth: 0.3 };
const slime = { foot: 0, head: 1.1, halfWidth: 0.6, halfDepth: 0.55 };
const dummy = { foot: 0.4, head: 1.925, halfWidth: 0.625, halfDepth: 0.263 };
const actor = (x, z, yaw, box, y = 0) => ({ position: { x, y, z }, yaw, box });
const candidates = (actors) => actors.map((body, target) => ({ target, ...body }));

const views = [
  {
    name: 'survival field',
    lens: survivalCameraLens,
    pose: survivalCameraPose({ x: 1.5, z: -2 }, hero.head),
    caster: { x: 1.5, z: -2 },
    actors: [
      actor(1.5, -2, 0.4, hero),
      actor(4, 1, 0.7, slime),
      actor(-0.6, -3, -1.2, dummy),
      // Stands behind the hero along the view, so the two boxes overlap on screen.
      actor(2.1, -1, 2.2, slime),
      actor(3.9, -2.9, 0, slime, 0.8),
    ],
  },
  {
    name: 'raid chase',
    // Babylon's raid still picks by mesh bounds until the raid moves to the shared frame.
    meshPicking: true,
    lens: RAID_CAMERA,
    pose: raidCameraPose({ x: 2, z: 20 }, raidCameraRig('target')),
    caster: { x: 2, z: 20 },
    actors: [
      actor(2, 20, 0, hero),
      actor(-3, 26, Math.PI, hero),
      actor(5, 31, 0.3, hero),
      actor(2.4, 24, -0.5, hero),
      actor(-1, 22, 1, hero, 1.5),
    ],
  },
];

// The second surface renders at twice its CSS size; aim works in CSS pixels either way.
const surfaces = [
  { left: 24, top: 36, width: 1280, height: 720, scale: 1 },
  { left: 0, top: 0, width: 390, height: 700, scale: 2 },
];

function cursorsOver({ left, top, width, height }) {
  const cursors = [];
  // One column and row lie just outside the surface.
  for (let column = -1; column <= 24; column++)
    for (let row = -1; row <= 16; row++)
      cursors.push({
        clientX: left + ((column + 0.37) / 24) * width,
        clientY: top + ((row + 0.61) / 16) * height,
      });
  return cursors;
}

function open(t, { lens, pose, actors }, surface) {
  const bounds = {
    ...surface,
    x: surface.left,
    y: surface.top,
    right: surface.left + surface.width,
    bottom: surface.top + surface.height,
  };
  const canvas = { getBoundingClientRect: () => bounds };

  const engine = new NullEngine({
    renderWidth: surface.width * surface.scale,
    renderHeight: surface.height * surface.scale,
  });
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const babylon = babylonCamera(scene, 'parity', lens, pose.eye);
  babylon.setPose(pose);
  const bodies = actors.map(({ position, yaw, box }, slot) => {
    const mesh = MeshBuilder.CreateBox(
      `actor-${slot}`,
      { width: box.halfWidth * 2, height: box.head - box.foot, depth: box.halfDepth * 2 },
      scene,
    );
    mesh.position.set(position.x, position.y + (box.foot + box.head) / 2, position.z);
    mesh.rotation.y = yaw;
    return { target: slot, meshes: [mesh] };
  });
  scene.render();

  const three = threeCamera(lens);
  three.camera.aspect = surface.width / surface.height;
  three.camera.updateProjectionMatrix();
  three.setPose(pose);

  return {
    bounds,
    viewports: {
      shared: perspectiveViewport(
        () => pose,
        lens,
        () => bounds,
      ),
      three: createGameViewport(three.camera, canvas).viewport,
      babylon: createSceneViewport(babylon.camera, canvas),
    },
    /** Babylon's mesh-bound picking, on boxes of the shared size. */
    pickMeshes: (cursor, eligible) =>
      nearestTarget(scene, bodies, bounds, cursor, AIM_CONTROLS.targetRadiusPx, eligible),
  };
}

const pickBoxes = (viewport, bounds, actors, cursor, eligible) =>
  pickActorBox(
    viewport.project,
    bounds,
    cursor,
    AIM_CONTROLS.targetRadiusPx,
    candidates(actors),
    eligible,
  );

const eligibility = [
  ['every target', () => true],
  ['no eligible target', () => false],
  ['enemies only', (slot) => slot !== 0],
  ['one far target', (slot) => slot === 2],
];

for (const view of views) {
  for (const surface of surfaces) {
    const label = `${view.name} at ${surface.width}×${surface.height}`;

    test(`every renderer aims at the same ground point: ${label}`, (t) => {
      const { viewports } = open(t, view, surface);
      const { shared, ...engines } = viewports;
      // Babylon keeps single-precision matrices, so compare below a millimetre and 0.01 px.
      const metres = 1e-3;
      const pixels = 1e-2;
      let grounded = 0;
      let limited = 0;
      for (const cursor of cursorsOver(surface)) {
        const at = `at ${cursor.clientX.toFixed(1)},${cursor.clientY.toFixed(1)}`;
        const point = groundPointAt(shared, cursor);
        const range = 9;
        const placed = pickGroundAim(shared, cursor, view.caster, range);
        if (point) grounded++;
        if (placed.limitedCursor) limited++;
        for (const [name, viewport] of Object.entries(engines)) {
          const other = groundPointAt(viewport, cursor);
          assert.equal(!!other, !!point, `${name} disagrees on reaching the ground ${at}`);
          if (point) {
            // Ground far from the camera spans less of a pixel, so scale by its distance.
            const far = Math.max(1, Math.hypot(point.x - view.caster.x, point.z - view.caster.z));
            const allowed = metres * far;
            assert.ok(Math.abs(other.x - point.x) < allowed, `${name} ground x ${at}`);
            assert.ok(Math.abs(other.z - point.z) < allowed, `${name} ground z ${at}`);
          }
          const next = pickGroundAim(viewport, cursor, view.caster, range);
          assert.equal(!!next.limitedCursor, !!placed.limitedCursor, `${name} range limit ${at}`);
          assert.ok(Math.abs(next.point.x - placed.point.x) < metres, `${name} placement x ${at}`);
          assert.ok(Math.abs(next.point.z - placed.point.z) < metres, `${name} placement z ${at}`);
          if (placed.limitedCursor) {
            const dx = next.limitedCursor.clientX - placed.limitedCursor.clientX;
            const dy = next.limitedCursor.clientY - placed.limitedCursor.clientY;
            assert.ok(Math.hypot(dx, dy) < pixels, `${name} limited cursor ${at}`);
          }
        }
      }
      // The sweep has to cover free aim and range-limited aim to mean anything.
      assert.ok(grounded > 100, `only ${grounded} cursors reached the ground`);
      assert.ok(limited > 100, `only ${limited} cursors were limited by range`);
    });

    test(`every renderer picks the same target: ${label}`, (t) => {
      const { viewports, bounds, pickMeshes } = open(t, view, surface);
      const picked = new Map();
      for (const [rule, eligible] of eligibility) {
        for (const cursor of cursorsOver(surface)) {
          const at = `${rule} at ${cursor.clientX.toFixed(1)},${cursor.clientY.toFixed(1)}`;
          const expected = pickBoxes(viewports.shared, bounds, view.actors, cursor, eligible);
          for (const name of ['three', 'babylon'])
            assert.equal(
              pickBoxes(viewports[name], bounds, view.actors, cursor, eligible),
              expected,
              `${name} picks another target with ${at}`,
            );
          if (view.meshPicking)
            assert.equal(
              pickMeshes(cursor, eligible),
              expected,
              `Babylon mesh picking picks another target with ${at}`,
            );
          picked.set(expected, (picked.get(expected) ?? 0) + 1);
        }
      }
      // Every actor and the empty ground must be hit somewhere in the sweep.
      for (const slot of [undefined, ...view.actors.keys()])
        assert.ok(picked.get(slot), `no cursor picked ${slot ?? 'nothing'}`);
    });
  }
}

// The survival field's own aim answers, from a frame of a real practice session.
for (const encounter of ['slime', 'target']) {
  for (const surface of surfaces) {
    test(`the survival field answers like every renderer's camera: ${encounter} at ${surface.width}×${surface.height}`, (t) => {
      const practice = new HeroPractice('hammer', encounter);
      const clips = { has: () => true, duration: () => 1 };
      const models = {
        hero: clips,
        heroHeight: hero.head,
        slime: clips,
        boxes: { hero, slime },
      };
      const frame = createSurvivalFrames(
        practice,
        models,
      )({
        position: practice.position,
        delta: { x: 0, z: 0 },
        height: 0,
        seconds: 0,
        dt: 0,
        subtick: 0,
        reducedMotion: false,
      });
      const box = { ...models.boxes, target: survivalPracticeTarget.box };
      const actors = frame.actors.map(({ kind, position, yaw = 0 }) => ({
        position,
        yaw,
        box: box[kind],
      }));
      const { viewports, bounds } = open(
        t,
        { lens: survivalCameraLens, pose: frame.camera, actors },
        surface,
      );
      const aim = createSurvivalAim(viewports.shared, () => bounds, models.boxes);
      assert.equal(
        aim.aimAt({ clientX: bounds.left + 10, clientY: bounds.bottom - 10 }),
        undefined,
      );
      aim.show(frame);

      const picked = new Set();
      for (const cursor of cursorsOver(surface)) {
        const at = `at ${cursor.clientX.toFixed(1)},${cursor.clientY.toFixed(1)}`;
        const point = aim.aimAt(cursor);
        const placed = aim.placement(cursor, practice.position, 9);
        const target = aim.pickTarget(cursor, AIM_CONTROLS.targetRadiusPx, () => true);
        picked.add(target);
        for (const [name, viewport] of Object.entries(viewports)) {
          const other = groundPointAt(viewport, cursor);
          assert.equal(!!other, !!point, `${name} disagrees on reaching the ground ${at}`);
          if (point) {
            const far = Math.max(1, Math.hypot(point.x, point.z));
            assert.ok(Math.abs(other.x - point.x) < 1e-3 * far, `${name} ground x ${at}`);
            assert.ok(Math.abs(other.z - point.z) < 1e-3 * far, `${name} ground z ${at}`);
          }
          const next = pickGroundAim(viewport, cursor, practice.position, 9);
          assert.ok(Math.abs(next.point.x - placed.point.x) < 1e-3, `${name} placement x ${at}`);
          assert.ok(Math.abs(next.point.z - placed.point.z) < 1e-3, `${name} placement z ${at}`);
          assert.equal(
            pickBoxes(viewport, bounds, actors, cursor, () => true),
            target,
            `${name} picks another target ${at}`,
          );
        }
      }
      // Far targets leave the narrow surface; the hero, an enemy and empty ground are always hit.
      assert.ok(picked.has(undefined) && picked.has(0), 'the sweep misses the hero or the ground');
      assert.ok(picked.size >= 3, `only ${picked.size} different answers in the sweep`);

      // Damage numbers start above the bar of the actor that was hit.
      for (const [slot, { position, barHeight }] of frame.actors.entries()) {
        const change = { target: slot, x: position.x, z: position.z, elevation: 0.5 };
        const shown = aim.projectHealthChange(change);
        const anchor = { ...position, y: 0.5 + barHeight + survivalDamageNumberRise };
        for (const [name, viewport] of Object.entries(viewports)) {
          const expected = visibleProjectedPoint(viewport.project(anchor));
          assert.equal(!!shown, !!expected, `${name} number visibility for ${slot}`);
          if (!shown) continue;
          assert.ok(Math.abs(shown.x - expected.x) < 1e-4, `${name} number x for ${slot}`);
          assert.ok(Math.abs(shown.y - expected.y) < 1e-4, `${name} number y for ${slot}`);
        }
      }
    });
  }
}
