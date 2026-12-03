import assert from 'node:assert/strict';
import test from 'node:test';
import { MeshBuilder, NullEngine, Scene } from '@babylonjs/core';
import { AIM_CONTROLS } from '#content/combat/aim-controls.ts';
import { RAID_CAMERA, raidCameraPose, raidCameraRig } from '#game/raid/movement/raid-sight.ts';
import { perspectiveViewport, projectActorBox } from '#presentation/camera/perspective-viewport.ts';
import { groundPointAt, pickGroundAim } from '#presentation/combat/ground-aim.ts';
import { createTargetPicker } from '#presentation/combat/target-pick.ts';
import { survivalCameraLens, survivalCameraPose } from '#presentation/survivors/survival-camera.ts';
import { nearestTarget } from '../../src/platform/browser/babylon/aim/target-pick.ts';
import { createSceneCamera as babylonCamera } from '../../src/platform/browser/babylon/rendering/scene-camera.ts';
import { createSceneViewport } from '../../src/platform/browser/babylon/rendering/scene-viewport.ts';
import { createGameViewport } from '../../src/platform/browser/three/game-coordinates.ts';
import { createSceneCamera as threeCamera } from '../../src/platform/browser/three/rendering/scene-camera.ts';

/**
 * The same camera, cursor and actors must give the same aim point and the same picked target in
 * every renderer. Unity answers from the shared viewport, so it stands in for native hosts here.
 * Whether a native camera really applies the pose is checked on screen, not in this file.
 * docs/architecture/ENGINE-ROADMAP.md
 */
const hero = { foot: 0, head: 2.28, halfWidth: 0.45, halfDepth: 0.3 };
const slime = { foot: 0, head: 1.1, halfWidth: 0.6, halfDepth: 0.55 };
const dummy = { foot: 0.4, head: 1.925, halfWidth: 0.625, halfDepth: 0.263 };
const actor = (x, z, yaw, box, y = 0) => ({ position: { x, y, z }, yaw, box });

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
    /** The mesh-bound picking Babylon uses today, on boxes of the shared size. */
    pickMeshes: (cursor, eligible) =>
      nearestTarget(scene, bodies, bounds, cursor, AIM_CONTROLS.targetRadiusPx, eligible),
  };
}

function pickBoxes(viewport, bounds, actors, cursor, eligible) {
  const pick = createTargetPicker(bounds, cursor, AIM_CONTROLS.targetRadiusPx);
  for (const [slot, { position, yaw, box }] of actors.entries()) {
    const allowed = eligible(slot);
    if (!pick.accepts(allowed)) continue;
    const projected = projectActorBox(viewport.project, bounds, position, yaw, box);
    pick.offer(slot, allowed, projected.bounds, projected.depth);
  }
  return pick.result();
}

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
