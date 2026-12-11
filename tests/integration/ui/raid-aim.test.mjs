import assert from 'node:assert/strict';
import test from 'node:test';
import { FreeCamera, Matrix, NullEngine, Scene, Vector3, Viewport } from '@babylonjs/core';
import { perspectiveViewport } from '@run-and-raid/engine-core/runtime/viewport.ts';
import { aimGuideDraws } from '#presentation/combat/aim/aim-guide.ts';
import { pickGroundAim } from '#presentation/combat/aim/ground-aim.ts';
import { createRaidAim, raidAimGuideDraws } from '#presentation/raid/raid-aim.ts';
import { createRaidPresentation } from '#presentation/raid/raid-presentation.ts';
import { createSceneViewport } from '../../fixtures/babylon-scene-viewport.ts';
import { combatantHeight } from '../../../src/game/combat/combatant-height.ts';
import { RaidMatch, WAGON } from '../../../src/game/raid/raid-match.ts';
import { RAID_LEAP_TICKS, RAID_RUN_LIMIT_X } from '../../../src/game/raid/raid-rules.ts';
import { RAID_FRONT_Z } from '../../../src/game/raid/movement/runner-motion.ts';
import {
  RAID_CAMERA,
  raidCameraPose,
  raidCameraRig,
} from '../../../src/game/raid/movement/raid-sight.ts';
import { wagonCenter } from '../../../src/game/raid/arena/wagon.ts';
import { WAGON_BODY } from '../../../src/game/structures/wagon.ts';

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
      const caster = match.combatants[0];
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
  const runner = match.combatants[0];
  for (const pawn of match.combatants) Object.assign(pawn, { basic: 10000, z: -35 });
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
  const [lane] = guide(aim).lanes;
  assert.ok(lane.z + Math.cos(lane.yaw) * lane.length > farSide);
  assert.ok(match.cast(0, 0, { dx: point.x - runner.x, dz: point.z - runner.z }));
  let traversed = false;
  let hit = 0;
  for (let i = 0; i < 75; i++) {
    match.step();
    if (runner.objectiveDamage > 0) hit ||= runner.objectiveDamage;
    traversed ||= match.projectiles.some((shot) => shot.z > farSide);
  }
  assert.ok(traversed);
  assert.ok(hit > 0);
  assert.equal(runner.objectiveDamage, hit);
  assert.ok(runner.z <= RAID_FRONT_Z);
});

/**
 * The flight lanes among a guide's draws. Each is a shaft ribbon and then a head that narrows to
 * its tip; a lane is where the shaft starts, its heading and how far the tip is.
 */
function lanesOf(draws) {
  const tapers = (draw) =>
    draw?.kind === 'polyline' &&
    draw.offsets?.length === 2 &&
    Math.hypot(draw.offsets[1].x, draw.offsets[1].z) < 0.01;
  return draws.flatMap((head, index) => {
    if (!tapers(head)) return [];
    const [start] = draws[index - 1].points;
    const tip = head.points[1];
    const dx = tip.x - start.x;
    const dz = tip.z - start.z;
    return [{ x: start.x, z: start.z, yaw: Math.atan2(dx, dz), length: Math.hypot(dx, dz), head }];
  });
}

/** The parts of the aim preview a frame draws, by what each one shows. */
function guide(aim) {
  const draws = aim ? aimGuideDraws(aim) : [];
  const rings = draws.filter((draw) => draw.kind === 'ring');
  const thick = rings.filter((ring) => ring.thickness !== undefined);
  const lines = draws.filter((draw) => draw.kind === 'polyline');
  return {
    draws,
    // The cast range is a hairline; what the skill touches is a band.
    range: rings.find((ring) => ring.thickness === undefined),
    footprint: thick.find((ring) => ring.radius !== 0.42),
    arrival: thick.find((ring) => ring.radius === 0.42),
    field: draws.find((draw) => draw.kind === 'disc'),
    sector: draws.find((draw) => draw.kind === 'sector'),
    rim: draws.some((draw) => draw.kind === 'sector') ? lines.at(-1) : undefined,
    arc: lines.find((line) => line.points.some((point) => point.y > 0.2)),
    lanes: lanesOf(draws),
  };
}

test('the ground guide starts at the caster, stops at reach and shows a field at its true radius', () => {
  const match = new RaidMatch();
  const player = match.combatants[0];
  const duelist = new RaidMatch('rend');
  const targeted = duelist.previewSkill(0, 1, WAGON, 'wagon');
  let shown = guide(targeted);
  assert.ok(!shown.lanes.length && !shown.sector && shown.footprint);
  assert.deepEqual(
    [shown.footprint.center.x, shown.footprint.center.z],
    [targeted.point.x, targeted.point.z],
  );
  const archer = new RaidMatch('longshot');
  for (const point of [WAGON, { x: 40, z: 2 }]) {
    const shot = archer.previewSkill(0, 0, point);
    shown = guide(shot);
    assert.ok(shown.sector && !shown.footprint && !shown.range);
    assert.deepEqual([shown.sector.center.x, shown.sector.center.z], [player.x, player.z]);
    const heading = Math.atan2(point.x - player.x, point.z - player.z);
    const edges = [shot.flight.angles[0], shot.flight.angles.at(-1)];
    assert.ok(Math.abs(shown.sector.radius - shot.range) < 1e-9);
    assert.ok(Math.abs(shown.sector.yaw - shown.sector.halfAngle - heading - edges[0]) < 1e-9);
    assert.ok(Math.abs(shown.sector.yaw + shown.sector.halfAngle - heading - edges[1]) < 1e-9);
    assert.deepEqual(
      [shot.kind, shot.status, shot.count, shot.target],
      ['direction', 'ready', undefined, undefined],
    );
    // The rim runs out from the caster, around the arc at full range and back.
    assert.deepEqual(shown.rim.points[0], shown.rim.points.at(-1));
    for (const { x, z } of shown.rim.points.slice(1, -1))
      assert.ok(Math.abs(Math.hypot(x - player.x, z - player.z) - shot.range) < 1e-9);
  }
  archer.combatants[0].rage = 100;
  const ultimate = archer.previewSkill(0, 3, null, 'wagon');
  assert.equal(ultimate.status, 'ready');
  shown = guide(ultimate);
  assert.ok(!shown.lanes.length && shown.footprint && shown.range);
  assert.deepEqual(
    [shown.footprint.center.x, shown.footprint.center.z],
    [ultimate.point.x, ultimate.point.z],
  );
  const swordsman = new RaidMatch('kaiken');
  swordsman.move(0, 0, 0.4);
  swordsman.combatants[0].appliedBrake = 0.4;
  const blades = swordsman.previewSkill(0, 1, { x: 9, z: 4 });
  shown = guide(blades);
  assert.equal(shown.lanes.length, 3);
  assert.ok(!shown.sector);
  assert.ok(swordsman.cast(0, 1, { dx: 9 - blades.origin.x, dz: 4 - blades.origin.z }));
  while (swordsman.tick < swordsman.actions[0].releaseTick) swordsman.step();
  for (const [i, lane] of shown.lanes.entries()) {
    const { x, z, yaw, length } = lane;
    const p = swordsman.projectiles[i];
    assert.ok(
      Math.hypot(
        x + Math.sin(yaw) * length - p.x - p.remaining * p.dx,
        z + Math.cos(yaw) * length - p.z - p.remaining * p.dz,
      ) < 1e-5,
    );
  }
  assert.equal(guide(swordsman.previewSkill(0, 0, WAGON)).lanes.length, 1);
  const leap = match.previewSkill(0, 1, { x: 3, z: 2 });
  shown = guide(leap);
  assert.ok(shown.arc && shown.footprint && !shown.lanes.length);
  const [takeoff, landing] = [shown.arc.points[0], shown.arc.points.at(-1)];
  assert.ok(
    Math.abs(
      Math.hypot(landing.x - takeoff.x, landing.z - takeoff.z) -
        Math.hypot(leap.landingImpact.x - player.x, leap.landingImpact.z - player.z),
    ) < 1e-9,
  );
  assert.deepEqual(
    [shown.footprint.center.x, shown.footprint.center.z, shown.footprint.radius],
    [3, -1, 2.5],
  );
  const field = duelist.previewSkill(0, 2, { x: 2, z: 3 });
  shown = guide(field);
  assert.ok(!shown.lanes.length && shown.footprint && shown.range && !shown.arc);
  assert.deepEqual(
    [shown.field.center.x, shown.field.center.z, shown.field.radius],
    [2, 3, field.radius],
  );
  assert.deepEqual(
    [shown.footprint.center.x, shown.footprint.center.z, shown.footprint.radius],
    [2, 3, field.radius],
  );
  assert.deepEqual(
    [shown.range.center.x, shown.range.center.z, shown.range.radius],
    [player.x, player.z, field.range],
  );
  assert.deepEqual(guide(null).draws, []);
});

test('cast range extends beyond the movement boundary while the dash path and leap impact match body travel', () => {
  const frontOfGuide = ({ range }) => range.center.z + range.radius;
  const match = new RaidMatch('rildin');
  const runner = match.combatants[0];
  Object.assign(runner, { x: 0, z: RAID_FRONT_Z - 0.2 });
  assert.ok(match.move(0, 1, 0));
  const dash = match.previewSkill(0, 2, null);
  assert.ok(match.cast(0, 2));
  while (runner.dash) match.step();
  assert.ok(Math.hypot(dash.dash.end.x - runner.x, dash.dash.end.z - runner.z) < 1e-6);
  const hammer = new RaidMatch('hammer');
  const jumper = hammer.combatants[0];
  Object.assign(jumper, { x: RAID_RUN_LIMIT_X - 2, z: RAID_FRONT_Z });
  const requested = { x: RAID_RUN_LIMIT_X + 1, z: WAGON.z + 5 };
  const leap = hammer.previewSkill(0, 1, requested);
  const shown = guide(leap);
  assert.ok(Math.abs(frontOfGuide(shown) - jumper.z - leap.range) < 1e-6);
  assert.deepEqual(leap.point, requested);
  assert.deepEqual(
    [shown.footprint.center.x, shown.footprint.center.z],
    [RAID_RUN_LIMIT_X, RAID_FRONT_Z],
  );
  const arc = shown.arc.points;
  assert.ok(hammer.cast(0, 1, requested));
  for (let tick = 1; tick <= RAID_LEAP_TICKS; tick++) {
    hammer.step();
    assert.ok(jumper.x <= RAID_RUN_LIMIT_X + 1e-9 && jumper.z <= RAID_FRONT_Z + 1e-9);
    const vertex = ((arc.length - 1) * tick) / RAID_LEAP_TICKS;
    if (Number.isInteger(vertex)) {
      const sample = arc[vertex];
      assert.ok(Math.abs(sample.x - jumper.x) < 1e-6);
      assert.ok(Math.abs(sample.y - arc[0].y - combatantHeight(jumper)) < 1e-6);
      assert.ok(Math.abs(sample.z - jumper.z) < 1e-6);
    }
  }
  assert.deepEqual(
    hammer.actions.find((cue) => cue.slot === 0 && cue.skill === 1).to,
    leap.landingImpact,
  );
  const kaiken = new RaidMatch('kaiken');
  kaiken.combatants[0].z = RAID_FRONT_Z;
  const shot = kaiken.previewSkill(0, 0, WAGON);
  assert.ok(Math.abs(frontOfGuide(guide(shot)) - RAID_FRONT_Z - shot.range) < 1e-6);
});

test('targeted dashes and blinks preview the bounded arrival separately from their selected target', () => {
  for (const [hero, skill] of [
    ['swift', 1],
    ['theresa', 1],
    ['swift', 3],
    ['kali', 2],
    ['froze', 1],
  ]) {
    const match = new RaidMatch(hero);
    const [runner, , target] = match.combatants;
    for (const pawn of match.combatants) pawn.basic = 99;
    Object.assign(runner, { x: 0, z: RAID_FRONT_Z - 1, rage: 100 });
    Object.assign(target, { x: 1, z: WAGON.z + 1, stunned: 40 });
    const aim = match.previewSkill(0, skill, null, target.slot);
    assert.equal(aim.status, 'ready', hero);
    const expected = aim.dash?.end ?? aim.blinkEnd;
    assert.ok(expected && expected.z <= RAID_FRONT_Z + 1e-8, hero);
    assert.ok(aim.point.z > expected.z, hero);
    const marker = guide(aim).arrival;
    assert.ok(marker, hero);
    assert.deepEqual([marker.center.x, marker.center.z], [expected.x, expected.z]);
    assert.ok(match.cast(0, skill, target.slot), hero);
    while (runner.dash) match.step();
    assert.deepEqual({ x: runner.x, z: runner.z }, expected, hero);
    assert.deepEqual(
      match.actions.find((action) => action.slot === 0 && action.skill === skill).motionImpact
        .point,
      expected,
      hero,
    );
  }
});

/** A raid scene with upright bodies, as the aim helper reads it. */
function sceneOf(pose, bodies, wagonActive = false) {
  const box = { foot: 0, head: 1, halfWidth: 0.5, halfDepth: 0.5 };
  return {
    frame: {
      camera: pose,
      positions: bodies.map((body) => body?.position),
      wagon: wagonCenter(0),
      wagonActive,
      view: { combatants: [] },
    },
    combatants: bodies.map((body) => body && { box, ally: false, pickable: true, yaw: 0, ...body }),
    barHeight: () => 2,
  };
}

function aimOver(pose, bounds) {
  const viewport = perspectiveViewport(
    () => pose,
    RAID_CAMERA,
    () => bounds,
  );
  return { viewport, aim: createRaidAim(() => bounds) };
}

test('exact picking hits the nearest active runner or the road through whatever is not a target', () => {
  const bounds = { left: 20, top: 30, width: 800, height: 400 };
  const pose = raidCameraPose({ x: 0, z: 0 });
  const { viewport, aim } = aimOver(pose, bounds);
  const cursor = viewport.projectToScreen({ x: 0, y: 0.5, z: 6 });
  assert.deepEqual(
    aim.pickTarget(cursor, 'either', 22, () => true),
    { point: null },
  );
  const front = { slot: 2, position: { x: 0, y: 0, z: 6 } };
  const behind = { slot: 3, position: { x: 0, y: 0, z: 9 } };
  aim.show(sceneOf(pose, [undefined, undefined, front, behind]));
  const hit = aim.pickTarget(cursor, 'either', 22, () => true);
  assert.equal(hit.target, 2);
  // The ray stops on the body, short of where it would reach the road.
  assert.ok(hit.point.z > 5.4 && hit.point.z < 6.6, `stopped at ${hit.point.z}`);
  aim.show(sceneOf(pose, [undefined, undefined, { ...front, pickable: false }]));
  const road = aim.pickTarget(cursor, 'either', 0, () => true);
  assert.equal(road.target, undefined);
  assert.ok(road.point.z > 6.5, 'the ray passes a body that cannot be picked');
  // A side leaves out the other team, and the wagon counts as an enemy.
  aim.show(sceneOf(pose, [undefined, undefined, { ...front, ally: true }]));
  assert.equal(aim.pickTarget(cursor, 'enemies', 22, () => true).target, undefined);
  assert.equal(aim.pickTarget(cursor, 'allies', 22, () => true).target, 2);
  aim.show(sceneOf(pose, [], true));
  const wagon = wagonCenter(0);
  const overWagon = viewport.projectToScreen({ x: wagon.x, y: 1.5, z: wagon.z });
  assert.equal(aim.pickTarget(overWagon, 'enemies', 0, () => true).target, 'wagon');
  assert.equal(aim.pickTarget(overWagon, 'allies', 0, () => true).target, undefined);
});

test('a reticle grazing a target selects the closest eligible body in display pixels', () => {
  const bounds = { left: 10, top: 20, width: 800, height: 400 };
  const pose = raidCameraPose({ x: 0, z: 0 });
  const { viewport, aim } = aimOver(pose, bounds);
  const rival = { slot: 2, position: { x: 0, y: 0, z: 8 } };
  const ally = { slot: 1, position: { x: 1.4, y: 0, z: 8 } };
  // The right edge of the rival on screen, at the height of its middle.
  const edge = Math.max(
    ...[-0.5, 0.5].flatMap((z) =>
      [0, 1].map((y) => viewport.projectToScreen({ x: 0.5, y, z: 8 + z }).clientX),
    ),
  );
  const { clientY } = viewport.projectToScreen({ x: 0.5, y: 0.5, z: 8 });
  const pick = (gap, eligible, bodies = [undefined, ally, rival]) => {
    aim.show(sceneOf(pose, bodies));
    return aim.pickTarget({ clientX: edge + gap, clientY }, 'either', 22, eligible).target;
  };
  // Just past the rival's edge the cursor is over neither body; both are within the reticle.
  const between = viewport.projectToScreen({ x: 0.9, y: 0.5, z: 8 }).clientX - edge;
  assert.ok(between > 0 && between < 22, `the gap is ${between} px`);
  assert.equal(
    pick(between, () => true, [undefined, undefined, rival]),
    2,
  );
  assert.equal(
    pick(between, (id) => id === 2),
    2,
  );
  assert.equal(
    pick(between, (id) => id === 1),
    1,
  );
  assert.equal(
    pick(23, (id) => id === 2, [undefined, undefined, rival]),
    undefined,
  );
  // Over the ally itself: the body under the cursor wins unless only another one is eligible.
  const over = viewport.projectToScreen({ x: 1.4, y: 0.5, z: 8 }).clientX - edge;
  assert.equal(
    pick(over, () => true),
    1,
  );
  assert.equal(
    pick(over, () => false),
    1,
  );
  assert.equal(
    pick(over, (id) => id === 2, [undefined, { ...ally, position: { x: 0.9, y: 0, z: 8 } }, rival]),
    2,
  );
  assert.equal(
    pick(1, (id) => id === 2, [undefined, undefined, { ...rival, pickable: false }]),
    undefined,
  );
});

test('damage numbers start over everything above the runner that was hit', () => {
  const bounds = { left: 0, top: 0, width: 800, height: 400 };
  const pose = raidCameraPose({ x: 0, z: 0 });
  const { viewport, aim } = aimOver(pose, bounds);
  const change = { target: 2, x: 0, z: 6, elevation: 0.5, tick: 0, amount: -10 };
  assert.equal(aim.projectHealthChange(change), null);
  aim.show(sceneOf(pose, []));
  const shown = aim.projectHealthChange(change);
  const expected = viewport.project({ x: 0, y: 0.5 + 2 + 0.15 * 0.75, z: 6 });
  assert.ok(Math.abs(shown.x - expected.x) < 1e-12 && Math.abs(shown.y - expected.y) < 1e-12);
  // Behind the camera there is nowhere to show it.
  assert.equal(aim.projectHealthChange({ ...change, z: -40 }), null);
});

test('the guide stays on the caster a frame draws between ticks', () => {
  const offset = { x: 0.12, z: 0.05 };
  // A sector, flight lanes and a leap arc with its landing ring.
  for (const [hero, skill, point] of [
    ['longshot', 0, WAGON],
    ['kaiken', 1, { x: 9, z: 4 }],
    ['hammer', 1, { x: 3, z: 2 }],
  ]) {
    const aim = new RaidMatch(hero).previewSkill(0, skill, point);
    const drawn = { x: aim.origin.x + offset.x, z: aim.origin.z + offset.z };
    const still = aimGuideDraws(aim);
    const moved = aimGuideDraws(aim, drawn);
    assert.equal(moved.length, still.length);
    assert.deepEqual(aimGuideDraws(aim, aim.origin), still);
    const points = (draw) => (draw.kind === 'polyline' ? draw.points : [draw.center]);
    for (const [index, draw] of moved.entries()) {
      const before = points(still[index]);
      for (const [at, after] of points(draw).entries()) {
        assert.ok(Math.abs(after.x - before[at].x - offset.x) < 1e-9, hero);
        assert.ok(Math.abs(after.z - before[at].z - offset.z) < 1e-9, hero);
      }
    }
  }
});

test('a placed aim stays under a still cursor while the caster is drawn between ticks', () => {
  const bounds = { left: 0, top: 0, width: 800, height: 400 };
  const match = new RaidMatch('hammer');
  const runner = match.combatants[0];
  Object.assign(runner, { x: 1, z: 4 });
  const cursorGround = { x: 3, z: 9 };
  const centres = [];
  // Within one tick the frame draws the caster further and further along, and the camera with it.
  for (const along of [0, 0.25, 0.5, 0.75, 0.99]) {
    const drawn = { x: runner.x + 0.2 * along, y: 0, z: runner.z + 0.25 * along };
    const pose = raidCameraPose(drawn);
    const { viewport, aim } = aimOver(pose, bounds);
    // The same spot of road under the cursor, seen from this frame's camera.
    const ahead = {
      x: cursorGround.x + drawn.x - runner.x,
      z: cursorGround.z + drawn.z - runner.z,
    };
    const cursor = viewport.projectToScreen({ ...ahead, y: 0 });
    aim.show(sceneOf(pose, [{ slot: 0, position: drawn }]));
    const { point } = aim.placement(cursor, runner, 13);
    const preview = match.previewSkill(0, 1, point);
    assert.equal(preview.status, 'ready');
    // The aimed spot, moved to where the frame draws the caster, is the spot under the cursor.
    const shown = {
      x: preview.point.x + drawn.x - runner.x,
      z: preview.point.z + drawn.z - runner.z,
    };
    assert.ok(Math.hypot(shown.x - ahead.x, shown.z - ahead.z) < 1e-6, String(along));
    // The landing ring keeps its place relative to the cursor instead of stepping once a tick.
    const ring = aimGuideDraws(preview, drawn).find(
      (draw) => draw.kind === 'ring' && draw.center.y > 0.1,
    );
    centres.push({ x: ring.center.x - ahead.x, z: ring.center.z - ahead.z });
  }
  for (const centre of centres)
    assert.ok(Math.hypot(centre.x - centres[0].x, centre.z - centres[0].z) < 1e-6);
});

test('a field preview uses the camera being drawn while aiming zooms during strafe and brake', () => {
  const bounds = { left: 0, top: 0, width: 960, height: 540 };
  const cursor = { clientX: 565, clientY: 339 };
  const match = RaidMatch.trainingGround('longshot');
  const caster = match.combatants[0];
  const aim = createRaidAim(() => bounds);
  let drawn;
  let preview;
  const presentation = createRaidPresentation(
    (frame, skill) => {
      drawn = frame;
      preview = skill;
      aim.show({ ...sceneOf(frame.camera, []), frame });
    },
    () => false,
    (frame, refresh) => aim.sample(frame, () => [], refresh),
  );
  const refresh = () => {
    const { range } = match.skillRange(0, 1);
    const { point, limitedCursor } = aim.placement(cursor, caster, range);
    assert.equal(limitedCursor, undefined);
    presentation.showAim(match.previewSkill(0, 1, point));
  };
  const project = perspectiveViewport(
    () => drawn.camera,
    RAID_CAMERA,
    () => bounds,
  );
  presentation.render(match, 0, 0);
  const chaseCamera = drawn.camera;
  refresh();
  for (const [ticks, subtick, dt, side, brake] of [
    [0, 0.21, 0.007, -1, 1],
    [1, 0.48, 0.042, -1, 1],
    [0, 0.73, 0.008, 1, 0],
    [2, 0.09, 0.045, 1, 1],
  ]) {
    assert.ok(match.move(0, side, brake));
    for (let i = 0; i < ticks; i++) match.step();
    presentation.render(match, dt, subtick, 0, [], undefined, false, 0, refresh);
    assert.equal(preview.status, 'ready');
    const guide = aimGuideDraws(preview, drawn.positions[0]);
    const ring = guide.find((draw) => draw.kind === 'ring' && draw.center.y > 0.1);
    const placed = project.projectToScreen({ ...ring.center, y: 0 });
    const error = Math.hypot(placed.clientX - cursor.clientX, placed.clientY - cursor.clientY);
    assert.ok(error < 1e-6, `guide is ${error} px from the cursor at subtick ${subtick}`);
  }
  assert.ok(drawn.camera.eye.y > chaseCamera.eye.y, 'the camera was easing into the aim pose');
});

test('a leap guide lands on the road edge as the caster moves between ticks', () => {
  const match = RaidMatch.trainingGround('hammer');
  const caster = match.combatants[0];
  Object.assign(caster, { x: RAID_RUN_LIMIT_X - 2, z: 0 });
  const aim = match.previewSkill(0, 1, { x: RAID_RUN_LIMIT_X + 3, z: 3 });
  assert.equal(aim.status, 'ready');
  for (const dx of [-0.15, -0.04, 0, 0.08, 0.15]) {
    const drawn = { x: caster.x + dx, y: 0, z: caster.z };
    const guide = raidAimGuideDraws(aim, { view: match, positions: [drawn] });
    const ring = guide.find((draw) => draw.kind === 'ring' && draw.center.y > 0.1);
    const arc = guide.find((draw) => draw.kind === 'polyline');
    assert.equal(ring.center.x, RAID_RUN_LIMIT_X);
    assert.equal(arc.points.at(-1).x, RAID_RUN_LIMIT_X);
    assert.equal(arc.points[0].x, drawn.x);
  }
});

test('the ring on a named target follows that target as it is drawn', () => {
  const match = new RaidMatch(['flare', 'jade', 'abyss', 'hammer']);
  Object.assign(match.combatants[0], { x: 0, z: -15 });
  Object.assign(match.combatants[2], { x: 1, z: -9 });
  const aim = match.previewSkill(0, 2, null, 2);
  assert.equal(aim.status, 'ready');
  const caster = { x: 0.1, z: -14.8 };
  const target = { x: 1.3, z: -8.9 };
  const draws = aimGuideDraws(aim, caster, target);
  const rings = draws.filter((draw) => draw.kind === 'ring' && draw.center.y > 0.1);
  assert.ok(rings.length > 0);
  for (const ring of rings)
    assert.ok(Math.hypot(ring.center.x - target.x, ring.center.z - target.z) < 2, 'on the target');
  // The cast range still stands on the caster.
  const extent = draws.find((draw) => draw.kind === 'ring' && draw.center.y < 0.1);
  assert.deepEqual([extent.center.x, extent.center.z], [caster.x, caster.z]);
});

test('an instant chain previews each leap it would make and rings what it would strike', () => {
  const match = new RaidMatch(['jade', 'hammer', 'rend', 'bastion']);
  const [jade, ally, rival, other] = match.combatants;
  Object.assign(jade, { x: 0, z: 0 });
  Object.assign(ally, { x: 0, z: 3 });
  Object.assign(rival, { x: 0, z: 6 });
  Object.assign(other, { x: 0, z: -30 });
  const aim = match.previewSkill(0, 2, null);
  assert.equal(aim.status, 'ready');
  const draws = aimGuideDraws(aim);
  const leaps = draws.filter((draw) => draw.kind === 'polyline' && draw.points.length === 2);
  assert.ok(leaps.length >= 2);
  assert.deepEqual(
    leaps.slice(0, 2).map(({ points: [from, to] }) => [from.z, to.z]),
    [
      [0, 3],
      [3, 6],
    ],
  );
  // The relay through the ally is fainter than the leap that strikes.
  assert.ok(leaps[0].ink.opacity < leaps[1].ink.opacity);
  const marks = draws.filter((draw) => draw.kind === 'ring' && draw.center.z === 6);
  assert.equal(marks.length, 1);
  // With no enemy within reach the guide turns red and marks nothing.
  rival.z = 30;
  const empty = aimGuideDraws(match.previewSkill(0, 2, null));
  assert.equal(empty.filter((draw) => draw.kind === 'ring' && draw.radius === 0.5).length, 0);
});
