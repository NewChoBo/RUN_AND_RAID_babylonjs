import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FreeCamera,
  Matrix,
  MeshBuilder,
  NullEngine,
  Ray,
  Scene,
  Vector3,
  Viewport,
} from '@babylonjs/core';
import { hitTarget, nearestTarget } from '../../src/platform/browser/babylon/aim/target-pick.ts';
import { createAimGuide } from '../../src/platform/browser/babylon/aim/aim-guide.ts';
import { createSceneViewport } from '../../src/platform/browser/babylon/rendering/scene-viewport.ts';
import { pickGroundAim } from '#presentation/combat/ground-aim.ts';
import { RaidMatch, raidRunnerHeight, WAGON } from '../../src/game/raid/raid-match.ts';
import { RAID_LEAP_TICKS, RAID_RUN_LIMIT_X } from '../../src/game/raid/raid-rules.ts';
import { RAID_FRONT_Z } from '../../src/game/raid/movement/runner-motion.ts';
import {
  RAID_CAMERA,
  raidCameraPose,
  raidCameraRig,
} from '../../src/game/raid/movement/raid-sight.ts';
import { WAGON_BODY, wagonCenter } from '../../src/game/raid/arena/wagon.ts';

test('ground aim can pick tiles beyond the movement boundary and clips distant or sky input to skill range', (t) => {
  const engine = new NullEngine({ renderWidth: 1600, renderHeight: 800 });
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const camera = new FreeCamera('chase', Vector3.Zero(), scene);
  camera.fov = RAID_CAMERA.fov;
  camera.minZ = RAID_CAMERA.near;
  camera.maxZ = RAID_CAMERA.far;
  const bounds = { left: 20, top: 30, width: 800, height: 400 };
  const viewport = new Viewport(bounds.left, bounds.top, bounds.width, bounds.height);
  const aimViewport = createSceneViewport(camera, { getBoundingClientRect: () => bounds });
  for (const [skill, range] of [
    [1, 13],
    [2, 15],
  ]) {
    for (const offset of [[-3, -2], [-7, 2], [0, 6], [20, 24], [-24, -2], null]) {
      const match = new RaidMatch(skill === 1 ? 'hammer' : 'rend');
      match.move(0, 0.5, 0.4);
      for (let tick = 0; tick < 12; tick++) match.step();
      const caster = match.runners[0];
      caster.z = 7;
      const { eye, look } = raidCameraPose(caster);
      camera.position.set(eye.x, eye.y, eye.z);
      camera.setTarget(new Vector3(look.x, look.y, look.z));
      scene.render();
      const project = (point) => {
        const p = Vector3.Project(
          new Vector3(point.x, 0, point.z),
          Matrix.IdentityReadOnly,
          camera.getTransformationMatrix(),
          viewport,
        );
        return { clientX: p.x, clientY: p.y };
      };
      const cursor = offset
        ? project({ x: caster.x + offset[0], z: caster.z + offset[1] })
        : { clientX: 610, clientY: 32 };
      const pick = (cursor) => pickGroundAim(aimViewport, cursor, caster, range);
      const { point, limitedCursor } = pick(cursor);
      if (offset) {
        const scale = Math.min(1, range / Math.hypot(...offset));
        const x = caster.x + offset[0] * scale;
        const z = caster.z + offset[1] * scale;
        assert.ok(Math.hypot(point.x - x, point.z - z) < 0.001);
        assert.equal(!!limitedCursor, scale < 1);
      } else {
        assert.ok(limitedCursor && point.x > caster.x && point.z > caster.z);
        assert.ok(Math.abs(Math.hypot(point.x - caster.x, point.z - caster.z) - range) < 0.001);
      }
      if (limitedCursor) {
        const release = pick(limitedCursor);
        assert.ok(Math.hypot(release.point.x - point.x, release.point.z - point.z) < 0.001);
      }
      assert.equal(match.previewSkill(0, skill, point).status, 'ready');
      assert.ok(match.cast(0, skill, point));
    }
  }
});

test('a projectile aimed at the road beyond the wagon follows that bearing past the hull', (t) => {
  const engine = new NullEngine({ renderWidth: 1440, renderHeight: 720 });
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const camera = new FreeCamera('chase', Vector3.Zero(), scene);
  camera.fov = RAID_CAMERA.fov;
  camera.minZ = RAID_CAMERA.near;
  camera.maxZ = RAID_CAMERA.far;

  const match = new RaidMatch('kaiken');
  const runner = match.runners[0];
  for (const pawn of match.runners) Object.assign(pawn, { basic: 10000, z: -35 });
  Object.assign(runner, { x: -1.2, z: RAID_FRONT_Z });
  const { eye, look } = raidCameraPose(runner, raidCameraRig('field'));
  camera.position.set(eye.x, eye.y, eye.z);
  camera.setTarget(new Vector3(look.x, look.y, look.z));
  scene.render();

  const farSide = wagonCenter(0).z + WAGON_BODY.halfDepth;
  const desired = { x: 0.6, z: farSide + 3 };
  const bounds = { left: 20, top: 30, width: 720, height: 360 };
  const projected = Vector3.Project(
    new Vector3(desired.x, 0, desired.z),
    Matrix.IdentityReadOnly,
    camera.getTransformationMatrix(),
    new Viewport(bounds.left, bounds.top, bounds.width, bounds.height),
  );
  const { range } = match.skillRange(0, 0);
  const { point } = pickGroundAim(
    createSceneViewport(camera, { getBoundingClientRect: () => bounds }),
    { clientX: projected.x, clientY: projected.y },
    runner,
    range,
  );
  assert.ok(Math.hypot(point.x - desired.x, point.z - desired.z) < 1e-4);
  const aim = match.previewSkill(0, 0, point);
  assert.equal(aim.status, 'ready');
  createAimGuide(scene)(aim);
  const lane = scene.getTransformNodeByName('skill flight lane');
  const guideTip = Vector3.TransformCoordinates(
    new Vector3(0, 0, 1),
    lane.computeWorldMatrix(true),
  );
  assert.ok(guideTip.z > farSide);
  assert.ok(match.cast(0, 0, { dx: point.x - runner.x, dz: point.z - runner.z }));
  let traversed = false;
  let hit = 0;
  for (let i = 0; i < 75; i++) {
    match.step();
    if (runner.wagonDamage > 0) hit ||= runner.wagonDamage;
    traversed ||= match.projectiles.some((shot) => shot.z > farSide);
  }
  assert.ok(traversed);
  assert.ok(hit > 0);
  assert.equal(runner.wagonDamage, hit);
  assert.ok(runner.z <= RAID_FRONT_Z);
});

test('the ground guide starts at the caster, stops at reach and shows a field at its true radius', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createAimGuide(scene);
  const match = new RaidMatch();
  const player = match.runners[0];
  const arrow = scene.getTransformNodeByName('skill flight direction');
  const footprint = scene.getMeshByName('skill footprint');
  const range = scene.getMeshByName('skill cast range');
  const duelist = new RaidMatch('rend');
  const targeted = duelist.previewSkill(0, 1, WAGON, 'wagon');
  draw(targeted);
  assert.ok(!arrow.isEnabled() && footprint.isEnabled());
  assert.deepEqual(
    [footprint.position.x, footprint.position.z],
    [targeted.point.x, targeted.point.z],
  );
  const archer = new RaidMatch('longshot');
  for (const point of [WAGON, { x: 40, z: 2 }]) {
    const shot = archer.previewSkill(0, 0, point);
    draw(shot);
    assert.ok(arrow.isEnabled() && !footprint.isEnabled());
    assert.deepEqual([arrow.position.x, arrow.position.z], [player.x, player.z]);
    assert.equal(arrow.rotation.y, Math.atan2(point.x - player.x, point.z - player.z));
    const sector = scene.getMeshByName('skill volley sector');
    assert.ok(sector.isEnabled() && !range.isEnabled());
    const vertices = sector.getVerticesData('position');
    const edges = [3, vertices.length - 3];
    for (const [i, offset] of edges.entries()) {
      const x = vertices[offset],
        z = vertices[offset + 2];
      assert.ok(Math.abs(Math.hypot(x, z) * sector.scaling.z - shot.range) < 1e-5);
      assert.ok(Math.abs(Math.atan2(x, z) - shot.flight.angles.at(i ? -1 : 0)) < 1e-6);
    }
    assert.deepEqual(
      [shot.kind, shot.status, shot.count, shot.target],
      ['direction', 'ready', undefined, undefined],
    );
    assert.ok(scene.getMeshByName('skill volley rim').isEnabled());
  }
  archer.runners[0].rage = 100;
  const ultimate = archer.previewSkill(0, 3, null, 'wagon');
  assert.equal(ultimate.status, 'ready');
  draw(ultimate);
  assert.ok(!arrow.isEnabled() && footprint.isEnabled() && range.isEnabled());
  assert.deepEqual(
    [footprint.position.x, footprint.position.z],
    [ultimate.point.x, ultimate.point.z],
  );
  const swordsman = new RaidMatch('kaiken');
  swordsman.move(0, 0, 0.4);
  swordsman.runners[0].appliedBrake = 0.4;
  const blades = swordsman.previewSkill(0, 1, { x: 9, z: 4 });
  draw(blades);
  const lanes = arrow.getChildren().filter((n) => n.name === 'skill flight lane');
  assert.equal(lanes.length, 3);
  assert.ok(!scene.getMeshByName('skill volley sector').isEnabled());
  assert.ok(swordsman.cast(0, 1, { dx: 9 - blades.origin.x, dz: 4 - blades.origin.z }));
  while (swordsman.tick < swordsman.actions[0].releaseTick) swordsman.step();
  for (const [i, lane] of lanes.entries()) {
    const tip = Vector3.TransformCoordinates(new Vector3(0, 0, 1), lane.computeWorldMatrix(true));
    const p = swordsman.projectiles[i];
    assert.ok(lane.isEnabled());
    assert.ok(
      Math.hypot(tip.x - p.x - p.remaining * p.dx, tip.z - p.z - p.remaining * p.dz) < 1e-5,
    );
  }
  draw(swordsman.previewSkill(0, 0, WAGON));
  assert.deepEqual(
    lanes.map((lane) => lane.isEnabled()),
    [true, false, false],
  );
  const leap = match.previewSkill(0, 1, { x: 3, z: 2 });
  const arc = scene.getMeshByName('leap trajectory');
  draw(leap);
  assert.ok(arc.isEnabled() && footprint.isEnabled() && !arrow.isEnabled());
  assert.equal(
    arc.scaling.z,
    Math.hypot(leap.landingImpact.x - player.x, leap.landingImpact.z - player.z),
  );
  assert.deepEqual([footprint.position.x, footprint.position.z, footprint.scaling.x], [3, -1, 5]);
  const field = duelist.previewSkill(0, 2, { x: 2, z: 3 });
  draw(field);
  assert.ok(!arrow.isEnabled() && footprint.isEnabled() && range.isEnabled());
  const fill = scene.getMeshByName('skill ground area');
  assert.ok(fill.isEnabled());
  assert.deepEqual([fill.scaling.x, fill.scaling.y], [field.radius, field.radius]);
  assert.deepEqual(
    [footprint.position.x, footprint.position.z, footprint.scaling.x],
    [2, 3, field.radius],
  );
  assert.ok(!arc.isEnabled());
  const rim = range.getVerticesData('position');
  for (let i = 0; i < rim.length; i += 3) {
    const x = rim[i],
      z = rim[i + 2];
    assert.ok(Math.abs(Math.hypot(x * range.scaling.x, z * range.scaling.z) - field.range) < 0.001);
    assert.deepEqual([range.position.x, range.position.z], [player.x, player.z]);
  }
  draw(null);
  assert.ok(!arrow.isEnabled() && !footprint.isEnabled() && !range.isEnabled());
});

test('cast range extends beyond the movement boundary while the dash path and leap impact match body travel', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createAimGuide(scene);
  const boundary = scene.getMeshByName('skill cast range');
  const frontOfGuide = () => {
    const positions = boundary.getVerticesData('position');
    const z = positions.filter((_, index) => index % 3 === 2);
    return boundary.position.z + Math.max(...z) * boundary.scaling.z;
  };
  const match = new RaidMatch('rildin');
  const runner = match.runners[0];
  Object.assign(runner, { x: 0, z: RAID_FRONT_Z - 0.2 });
  assert.ok(match.move(0, 1, 0));
  const dash = match.previewSkill(0, 2, null);
  assert.ok(match.cast(0, 2));
  while (runner.dash) match.step();
  assert.ok(Math.hypot(dash.dash.end.x - runner.x, dash.dash.end.z - runner.z) < 1e-6);
  const hammer = new RaidMatch('hammer');
  const jumper = hammer.runners[0];
  Object.assign(jumper, { x: RAID_RUN_LIMIT_X - 2, z: RAID_FRONT_Z });
  const requested = { x: RAID_RUN_LIMIT_X + 1, z: WAGON.z + 5 };
  const leap = hammer.previewSkill(0, 1, requested);
  draw(leap);
  assert.ok(Math.abs(frontOfGuide() - jumper.z - leap.range) < 1e-6);
  const footprint = scene.getMeshByName('skill footprint').position;
  assert.deepEqual(leap.point, requested);
  assert.deepEqual([footprint.x, footprint.z], [RAID_RUN_LIMIT_X, RAID_FRONT_Z]);
  const arc = scene.getMeshByName('leap trajectory');
  const arcPoints = arc.getVerticesData('position');
  const arcWorld = arc.computeWorldMatrix(true);
  assert.ok(hammer.cast(0, 1, requested));
  for (let tick = 1; tick <= RAID_LEAP_TICKS; tick++) {
    hammer.step();
    assert.ok(jumper.x <= RAID_RUN_LIMIT_X + 1e-9 && jumper.z <= RAID_FRONT_Z + 1e-9);
    const vertex = ((arcPoints.length / 3 - 1) * tick) / RAID_LEAP_TICKS;
    if (Number.isInteger(vertex)) {
      const sample = Vector3.TransformCoordinates(
        Vector3.FromArray(arcPoints, vertex * 3),
        arcWorld,
      );
      assert.ok(Math.abs(sample.x - jumper.x) < 1e-6);
      assert.ok(Math.abs(sample.y - arc.position.y - raidRunnerHeight(jumper)) < 1e-6);
      assert.ok(Math.abs(sample.z - jumper.z) < 1e-6);
    }
  }
  assert.deepEqual(
    hammer.actions.find((cue) => cue.slot === 0 && cue.skill === 1).to,
    leap.landingImpact,
  );
  const kaiken = new RaidMatch('kaiken');
  kaiken.runners[0].z = RAID_FRONT_Z;
  const shot = kaiken.previewSkill(0, 0, WAGON);
  draw(shot);
  assert.ok(Math.abs(frontOfGuide() - RAID_FRONT_Z - shot.range) < 1e-6);
});

test('targeted dashes and blinks preview the bounded arrival separately from their selected target', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createAimGuide(scene);
  const marker = scene.getMeshByName('skill arrival point');
  for (const [hero, skill] of [
    ['swift', 1],
    ['theresa', 1],
    ['swift', 3],
    ['kali', 2],
    ['froze', 1],
  ]) {
    const match = new RaidMatch(hero);
    const [runner, , target] = match.runners;
    for (const pawn of match.runners) pawn.basic = 99;
    Object.assign(runner, { x: 0, z: RAID_FRONT_Z - 1, rage: 100 });
    Object.assign(target, { x: 1, z: WAGON.z + 1, stunned: 40 });
    const aim = match.previewSkill(0, skill, null, target.slot);
    assert.equal(aim.status, 'ready', hero);
    const expected = aim.dash?.end ?? aim.blinkEnd;
    assert.ok(expected && expected.z <= RAID_FRONT_Z + 1e-8, hero);
    assert.ok(aim.point.z > expected.z, hero);
    draw(aim);
    assert.ok(marker.isEnabled());
    assert.deepEqual([marker.position.x, marker.position.z], [expected.x, expected.z]);
    assert.ok(match.cast(0, skill, target.slot), hero);
    while (runner.dash) match.step();
    assert.deepEqual({ x: runner.x, z: runner.z }, expected, hero);
    assert.deepEqual(
      match.actions.find((action) => action.slot === 0 && action.skill === skill).motionImpact
        .point,
      expected,
      hero,
    );
    draw(null);
    assert.ok(!marker.isEnabled());
  }
});

test('exact picking hits the nearest active runner or the road through decorative geometry', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const ground = MeshBuilder.CreateGround('road', { width: 10, height: 10 }, scene);
  const runner = MeshBuilder.CreateBox('runner', {}, scene);
  runner.position.y = 1;
  const decoration = MeshBuilder.CreateBox('bridge railing', {}, scene);
  decoration.position.y = 3;
  for (const mesh of [ground, runner, decoration]) mesh.computeWorldMatrix(true);
  const ray = new Ray(new Vector3(0, 4, 0), Vector3.Down());
  const bodies = [{ target: 2, meshes: [runner] }];
  assert.equal(hitTarget(ray, ground, bodies).target, 2);
  runner.setEnabled(false);
  assert.deepEqual(hitTarget(ray, ground, bodies), {
    target: undefined,
    point: { x: 0, z: 0 },
  });
});

test('a reticle grazing a target selects the closest eligible body in display pixels', (t) => {
  const engine = new NullEngine({ renderWidth: 1600, renderHeight: 800 });
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const camera = new FreeCamera('eye', new Vector3(0, 0, -10), scene);
  camera.setTarget(Vector3.Zero());
  const model = MeshBuilder.CreateBox('rival', {}, scene);
  const ally = model.clone('ally');
  const bodies = [
    { target: 2, meshes: [model] },
    { target: 1, meshes: [ally] },
  ];
  ally.position.x = 1;
  scene.render();
  const bounds = {
    x: 10,
    y: 20,
    width: 800,
    height: 400,
    left: 10,
    top: 20,
    right: 810,
    bottom: 420,
  };
  const viewport = new Viewport(bounds.x, bounds.y, bounds.width, bounds.height);
  const right = Math.max(
    ...model
      .getBoundingInfo()
      .boundingBox.vectorsWorld.map(
        (v) => Vector3.Project(v, Matrix.IdentityReadOnly, scene.getTransformMatrix(), viewport).x,
      ),
  );
  const pick = (gap, eligible, candidates = bodies, direct) =>
    nearestTarget(
      scene,
      candidates,
      bounds,
      { clientX: right + gap, clientY: 220 },
      22,
      eligible,
      direct,
    );
  assert.equal(
    pick(16, () => true),
    1,
  );
  assert.equal(
    pick(16, (id) => id === 2),
    2,
  );
  assert.equal(
    pick(23, (id) => id === 2, [bodies[0]]),
    undefined,
  );
  assert.equal(
    pick(16, () => false),
    1,
  );
  assert.equal(
    pick(16, () => false, bodies, 2),
    2,
  );
  assert.equal(
    pick(16, (id) => id === 2, bodies, 1),
    2,
  );
  model.setEnabled(false);
  assert.equal(
    pick(1, (id) => id === 2, [bodies[0]]),
    undefined,
  );
});
