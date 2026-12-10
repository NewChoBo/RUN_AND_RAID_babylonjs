import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createThirdPersonCamera,
  clampPitch,
  thirdPersonDirection,
} from '#presentation/third-person/camera.ts';
import { createPracticeAim } from '#presentation/field/practice-aim.ts';
import { perspectiveViewport } from '@run-and-raid/engine-core/runtime/viewport.ts';
import { practiceCameraLens } from '#presentation/field/practice-camera.ts';
import { crosshairSkillOrder } from '#presentation/third-person/quick-cast.ts';
import { createPracticeFrames } from '#presentation/field/practice-frame.ts';
import { HeroPractice } from '#game/session/hero-practice.ts';
import { createFieldInput } from '../../../src/features/combat/field-input.ts';

const idle = { move: { x: 0, z: 0 }, auto: false, shoot: false, jump: false };
const up = { ...idle, directBasic: { facing: 0 } };
function step(practice, count) {
  for (let i = 0; i < count; i++) practice.step(idle);
}
function dummyField(hero) {
  const practice = new HeroPractice(hero, 'practice', 1, undefined, 'direct');
  for (const enemy of practice.match.combatants.slice(1)) Object.assign(enemy, { x: 20, z: 20 });
  return practice;
}

test('either shoulder offsets the eye without rotating the reticle away from the look heading', () => {
  const at = { x: 3, z: -1 };
  for (const yaw of [0, 0.7, Math.PI / 2, Math.PI]) {
    for (const shoulder of [-1, 1]) {
      const { eye, look } = createThirdPersonCamera(shoulder)({ yaw }).camera(at, 1.8, 3);
      const forward = thirdPersonDirection(0, 1, yaw);
      const side = thirdPersonDirection(1, 0, yaw);
      assert.ok(((eye.x - at.x) * side.x + (eye.z - at.z) * side.z) * shoulder > 0.8);
      assert.ok((eye.x - at.x) * forward.x + (eye.z - at.z) * forward.z < -4);
      assert.ok(Math.abs((look.x - eye.x) * side.x + (look.z - eye.z) * side.z) < 1e-8);
      assert.ok(eye.y > 3 + 1.8);
    }
  }
});

test('camera eases towards the body and out of cover while staying on the clear side', () => {
  const camera = createThirdPersonCamera();
  const at = { x: 0, z: 0 };
  const open = camera({ yaw: 0 }).camera(at, 1.8, 0);
  const near = camera({ yaw: 0 }).camera(at, 1.8, 0, (_, to) => to.z < -4.35, 1 / 60);
  assert.ok(near.eye.z > open.eye.z && near.eye.z < -4);
  const blocked = camera({ yaw: 0 }).camera(at, 1.8, 0, (_, to) => to.z < -1, 1 / 60);
  assert.ok(blocked.eye.z >= -1 && blocked.eye.x < near.eye.x);
  const firstClear = camera({ yaw: 0 }).camera(at, 1.8, 0, undefined, 1 / 60);
  assert.ok(firstClear.eye.z < blocked.eye.z && firstClear.eye.z > open.eye.z);
  let settled;
  for (let i = 0; i < 120; i++) settled = camera({ yaw: 0 }).camera(at, 1.8, 0, undefined, 1 / 60);
  assert.ok(Math.abs(settled.eye.z - open.eye.z) < 1e-6);
  const moving = camera({ yaw: 0 }).camera({ x: 1, z: 0 }, 1.8, 0, undefined, 1 / 60);
  assert.ok(moving.eye.x > open.eye.x && moving.eye.x < open.eye.x + 0.5);
});

test('a high leap is followed without a cut, while a teleport still cuts', () => {
  const camera = createThirdPersonCamera();
  const at = { x: 0, z: 0 };
  const dt = 1 / 144;
  let previous = camera({ yaw: 0 }).camera(at, 1.8, 0, undefined, dt).eye;
  const rest = previous.y;
  let feet = 0;
  // Two jumps stacked to 6.4 m, then a fall at 20 m/s: Longshot's double jump or Rolling Shot.
  const path = [
    ...Array.from({ length: 58 }, () => 16 * dt),
    ...Array.from({ length: 45 }, () => 0),
    ...Array.from({ length: 46 }, () => -20 * dt),
  ];
  for (const rise of path) {
    feet = Math.max(0, feet + rise);
    const { eye } = camera({ yaw: 0 }).camera(at, 1.8, feet, undefined, dt);
    assert.ok(Math.abs(eye.y - previous.y) < 25 * dt, 'the eye never jumps between frames');
    assert.ok(Math.abs(eye.y - rest - feet) < 2.4, 'the hero stays near the centre of view');
    previous = eye;
  }
  const placed = camera({ yaw: 0 }).camera({ x: 10, z: 0 }, 1.8, 0, undefined, dt).eye;
  assert.ok(Math.abs(placed.x - 10 - (previous.x - at.x)) < 1e-9);
});

test('strafing keeps the body facing the input heading independently of the camera', () => {
  const field = dummyField('hammer');
  const facing = Math.PI / 2;
  const move = thirdPersonDirection(-1, 0, facing);
  field.step({ ...idle, move, facing });
  assert.ok(field.position.z > 0);
  assert.equal(field.facing, facing);
  const frame = createPracticeFrames(field, {
    hero: { has: () => true, duration: () => 1 },
    heroHeight: 2,
  })({
    position: field.position,
    delta: field.position,
    height: 0,
    seconds: 0,
    dt: 0,
    subtick: 0,
    look: createThirdPersonCamera()({ yaw: facing }),
    reducedMotion: true,
  });
  assert.equal(frame.actors[0].yaw, facing);
  assert.ok(frame.camera.eye.x < field.position.x);
  assert.ok(frame.camera.eye.z < field.position.z - 0.8);
});

test('direct controls never request automatic attacks, and each press goes out once', () => {
  let press = { facing: Math.PI };
  const input = createFieldInput((x, z) => ({ x, z }), {
    heading: () => Math.PI,
    takeAttack() {
      const next = press;
      press = undefined;
      return next;
    },
  });
  input.press('KeyA');
  const first = input.take();
  assert.deepEqual(first.move, { x: -1, z: 0 });
  assert.equal(first.auto, false);
  assert.equal(first.directBasic.facing, Math.PI);
  assert.equal(input.take().directBasic, undefined);
  assert.equal(createFieldInput((x, z) => ({ x, z })).take().auto, true);
});

test('a manual shot fires into empty space and cannot home on an off-axis or retreating target', () => {
  const field = dummyField('longshot');
  const [, near, farther] = field.match.combatants;
  Object.assign(near, { x: 1.2, z: 2 });
  Object.assign(farther, { x: 0, z: 5 });
  for (let i = 0; i < 90; i++) field.step({ ...idle, auto: true, shoot: true });
  assert.equal(field.match.actions.length, 0);
  field.step(up);
  const action = field.action;
  assert.equal(action?.skill, 'basic');
  assert.equal(action.trackedTarget, undefined);
  assert.equal(action.facing, 0);
  farther.x = 3;
  step(field, action.releaseTick - field.tick);
  assert.equal(field.match.homingShots.length, 0);
  assert.equal(field.match.basicProjectiles.length, 1);
  const shot = field.match.basicProjectiles[0];
  assert.equal(shot.dx, 0);
  assert.equal(shot.dz, 1);
  step(field, 90);
  assert.equal(field.damage, 0);
  assert.ok(field.match.actions.every((a) => a.tick <= action.tick));
  const behind = field.match.combatants[3];
  Object.assign(behind, { x: 0, z: 5 });
  Object.assign(farther, { x: 0, z: 4 });
  field.step(up);
  step(field, 30);
  assert.ok(farther.hp < farther.stats.hp);
  assert.equal(near.hp, near.stats.hp);
  assert.equal(behind.hp, behind.stats.hp);
});

test('a manual swing starts without a target and resolves the front arc at contact', () => {
  const field = dummyField('hammer');
  field.step(up);
  const swing = field.action;
  assert.equal(swing?.skill, 'basic');
  const [, entering, behind, leaving] = field.match.combatants;
  Object.assign(entering, { x: 0.2, z: 1.6 });
  Object.assign(behind, { x: 0, z: -1 });
  Object.assign(leaving, { x: 1.5, z: 0 });
  step(field, swing.releaseTick - field.tick);
  assert.ok(entering.hp < entering.stats.hp);
  assert.equal(behind.hp, behind.stats.hp);
  assert.equal(leaving.hp, leaving.stats.hp);
});

function aimedField(yaw, pitch, others = [], rayBlocked) {
  const position = { x: 0, y: 0, z: 0 };
  const camera = createThirdPersonCamera()({ yaw, pitch: clampPitch(pitch) }).camera(
    position,
    1.8,
    0,
  );
  const rect = () => ({ left: 31, top: 19, width: 840, height: 390 });
  const viewport = perspectiveViewport(() => camera, practiceCameraLens, rect);
  const box = { halfWidth: 0.4, halfDepth: 0.4, foot: 0, head: 1.8 };
  const stage = createPracticeAim(viewport, rect, { hero: box, slime: box });
  stage.show({
    camera,
    rayBlocked,
    actors: [position, ...others].map((at, slot) => ({
      slot,
      position: at,
      visible: true,
      kind: slot ? 'slime' : 'hero',
      yaw: 0,
    })),
  });
  return stage;
}

test('centre ray obeys pitch, first body, terrain occlusion, and placement range', () => {
  const caster = { x: 0, z: 0, slot: 0 };
  const actors = [
    { x: 0, y: 0, z: 3 },
    { x: 0.9, y: 0, z: 6 },
    { x: 0.9, y: 0, z: 8 },
  ];
  const centre = aimedField(0, -0.17, actors).crosshair(caster, 4);
  assert.equal(centre.target, 2);
  assert.ok(Math.hypot(centre.point.x, centre.point.z) > 3.99);
  assert.ok(Math.hypot(centre.point.x, centre.point.z) < 4);
  assert.equal(aimedField(0, 0.6, actors).crosshair(caster, 8).target, undefined);
  assert.equal(aimedField(0, -0.17, [actors[0]]).crosshair(caster, 8).target, undefined);
  assert.equal(
    aimedField(0, -0.17, actors, (_, to) => to.z >= 4).crosshair(caster, 8).target,
    undefined,
  );
  const floor = aimedField(0, -0.6).crosshair(caster, 12);
  assert.ok(Math.abs(floor.point.z - 1.9 / Math.tan(0.6)) < 1e-5);
  const sky = aimedField(Math.PI / 2, 1.2).crosshair(caster, 12);
  assert.ok(sky.point.x > 11.99 && sky.slope > 2);
  assert.ok(aimedField(0, -9).crosshair(caster, 12).atFeet);
});

test('the shot converges from the current muzzle onto the off-axis ground point in the reticle', () => {
  const caster = { x: -0.25, z: 0.2, height: 0.5, slot: 0 };
  const pitch = -0.4;
  const hit = aimedField(0, pitch).crosshair(caster, 20);
  const z = 1.9 / Math.tan(-pitch);
  const length = Math.hypot(0.9 - caster.x, z - caster.z);
  assert.ok(Math.abs(caster.x + Math.sin(hit.facing) * length - 0.9) < 1e-6);
  assert.ok(Math.abs(caster.z + Math.cos(hit.facing) * length - z) < 1e-6);
  assert.ok(Math.abs(caster.height + 1 + hit.slope * length) < 1e-6);
});

test('aim ignores bodies behind the caster and checks low cover from the release height', () => {
  const caster = { x: 0, z: 0, slot: 0 };
  const chaser = { x: 0.9, y: 1, z: -2 };
  const ahead = { x: 0.9, y: 0, z: 6 };
  assert.equal(aimedField(0, -0.17, [chaser, ahead]).crosshair(caster, 10).target, 2);
  assert.equal(aimedField(0, -0.17, [chaser]).crosshair(caster, 10).target, undefined);
  const overlapping = { x: 0.9, y: 1, z: 0.1 };
  assert.equal(aimedField(0, -0.17, [overlapping, ahead]).crosshair(caster, 10).target, 1);
  const lowWall = (from, to) => {
    if (from.z >= 3 || to.z < 3) return false;
    return from.y + (to.y - from.y) * ((3 - from.z) / (to.z - from.z)) <= 1.25;
  };
  const stage = aimedField(0, -0.17, [ahead], lowWall);
  const hit = stage.crosshair(caster, 10);
  assert.equal(hit.target, 1);
  assert.equal(hit.muzzleBlocked, true);
  const field = dummyField('longshot');
  Object.assign(field.match.combatants[1], ahead);
  assert.equal(crosshairSkillOrder(field, stage, 3), undefined);
  assert.equal(crosshairSkillOrder(field, stage, 0).direction.slope, hit.slope);
});

test('skill presses use the current reticle for direction, ground, and target, including a miss', () => {
  const field = dummyField('longshot');
  Object.assign(field.match.combatants[1], { x: 0.9, z: 6 });
  const atEnemy = aimedField(0, -0.17, [{ x: 0.9, y: 0, z: 6 }]);
  const side = aimedField(Math.PI / 2, 0.5);
  assert.equal(crosshairSkillOrder(field, atEnemy, 3).index, 1);
  assert.equal(crosshairSkillOrder(field, side, 3), undefined);
  const ground = crosshairSkillOrder(field, side, 1);
  assert.ok(ground.target.x > field.skillRange(1) - 0.01);
  assert.ok(ground.target.z < 0);
  const order = crosshairSkillOrder(field, side, 0);
  assert.ok(order.direction.dx > 0.99 && order.direction.slope > 0.5);
  field.step({
    ...idle,
    skill: order.skill,
    skillDirection: order.direction,
    move: { x: -1, z: 0 },
  });
  assert.ok(field.match.projectiles.some((s) => s.dx > 0.99 && s.slope > 0.5));

  const ward = dummyField('jade');
  assert.equal(crosshairSkillOrder(ward, side, 0), undefined);
  assert.equal(crosshairSkillOrder(ward, aimedField(0, -1.22), 0).index, 0);
});

test('pitched basic shots and directional volleys can pass over or hit a body on flat ground', () => {
  for (const skill of [false, true]) {
    for (const [slope, hits] of [
      [0, true],
      [1, false],
      [-1, false],
    ]) {
      const field = dummyField('longshot');
      const target = field.match.combatants[1];
      Object.assign(target, { x: 0, z: 4 });
      field.step(
        skill
          ? { ...idle, skill: 'q', skillDirection: { dx: 0, dz: 1, slope } }
          : { ...idle, directBasic: { facing: 0, slope } },
      );
      step(field, 45);
      assert.equal(target.hp < target.stats.hp, hits, JSON.stringify({ skill, slope }));
    }
  }
});

test('a steering skill starts along the reticle even while strafing', () => {
  const field = dummyField('kaiken');
  const slot = field.definition.skills.findIndex((rule) => rule.steeringCast);
  const order = crosshairSkillOrder(field, aimedField(Math.PI / 2, 0), slot);
  field.step({
    ...idle,
    move: { x: 0, z: -1 },
    skill: order.skill,
    skillDirection: order.direction,
  });
  const dash = field.combatant.dash;
  assert.ok(dash && dash.to.x > dash.from.x && dash.to.z < dash.from.z);
});
