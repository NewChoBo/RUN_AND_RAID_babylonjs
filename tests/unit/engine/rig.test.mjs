import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { composeMat4 as liteCompose, multiplyMat4 as liteMultiply } from '@babylonjs/lite';
import { measureBoneEdges } from '../../../packages/engine-core/src/rig/bone-edges.ts';
import { bonePoints, socketWorld } from '../../../packages/engine-core/src/rig/bone-space.ts';
import {
  axisAngleQuat,
  composeMat4,
  invertMat4,
  multiplyMat4,
  multiplyQuat,
  transformDirection,
  transformPoint,
  yawPitchRollQuat,
} from '../../../packages/engine-core/src/rig/matrix.ts';
import {
  aimPartTurn,
  bindPartAim,
  partFront,
} from '../../../packages/engine-core/src/rig/part-aim.ts';
import { readSkins } from '../../../packages/engine-driver-babylon-lite/src/bones.ts';
import {
  setScreenFacing,
  setYawPitchRoll,
} from '../../../packages/engine-driver-babylon-lite/src/rotation.ts';

// What Babylon.js computes for these inputs. Every driver, and the Unity and Unreal ports, is held
// to the same numbers.
const vectors = JSON.parse(
  readFileSync(new URL('../../fixtures/rig-vectors.json', import.meta.url), 'utf8'),
);
const tolerance = 1e-5;

function near(actual, expected, path = 'value') {
  if (typeof expected === 'number') {
    assert.ok(
      Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)),
      `${path}: ${actual} is not ${expected}`,
    );
    return;
  }
  if (Array.isArray(expected) || ArrayBuffer.isView(expected)) {
    assert.equal(actual.length, expected.length, `${path}: length`);
    for (let i = 0; i < expected.length; i++) near(actual[i], expected[i], `${path}[${i}]`);
    return;
  }
  for (const key of Object.keys(expected)) near(actual[key], expected[key], `${path}.${key}`);
}

/** A quaternion and its negation turn the same way. */
function sameTurn(actual, expected, path) {
  const sign = Math.sign(
    actual.x * expected.x + actual.y * expected.y + actual.z * expected.z + actual.w * expected.w,
  );
  near(
    { x: actual.x * sign, y: actual.y * sign, z: actual.z * sign, w: actual.w * sign },
    expected,
    path,
  );
}

test('rig matrices multiply, invert and carry points as Babylon does', () => {
  const { matrix } = vectors;
  near(multiplyMat4(matrix.a, matrix.b), matrix.multiply, 'multiply');
  near(invertMat4(matrix.a), matrix.invert, 'invert');
  near(transformPoint(matrix.a, matrix.point), matrix.transformPoint, 'transformPoint');
  near(
    transformDirection(matrix.a, matrix.direction),
    matrix.transformDirection,
    'transformDirection',
  );
  const { position, rotation, scale, result } = matrix.compose;
  near(composeMat4(position, rotation, scale), result, 'compose');
  assert.equal(invertMat4([0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), undefined);
});

test('rig turns compose as Babylon quaternions do', () => {
  const { yawPitchRoll, axisAngle, multiplyQuat: product } = vectors.matrix;
  sameTurn(
    yawPitchRollQuat(yawPitchRoll.yaw, yawPitchRoll.pitch, yawPitchRoll.roll),
    yawPitchRoll.result,
    'yawPitchRoll',
  );
  sameTurn(axisAngleQuat(axisAngle.axis, axisAngle.angle), axisAngle.result, 'axisAngle');
  sameTurn(multiplyQuat(product.a, product.b), product.result, 'multiplyQuat');
});

test('bone points and socketed shapes stand in the bone space', () => {
  const { boneWorld, points, placement } = vectors.boneSpace;
  near(bonePoints(boneWorld, points), vectors.boneSpace.bonePoints, 'bonePoints');
  near(socketWorld(boneWorld, placement), vectors.boneSpace.socketWorld, 'socketWorld');
});

test('a part turns yaw then pitch so its forward axis meets the target', () => {
  const { vertices, front, mountWorld, binding, targets, turns } = vectors.partAim;
  near(partFront(vertices), front, 'front');
  assert.equal(partFront([]), undefined);
  const bound = bindPartAim(mountWorld, front);
  near(bound, binding, 'binding');
  const pivotWorld = transformPoint(mountWorld, bound.pivot);
  for (const [index, target] of targets.entries()) {
    const turn = aimPartTurn(bound, mountWorld, target);
    sameTurn(turn, turns[index], `turn ${index}`);
    // The turned forward axis, in the world, points from the pivot at the target.
    const { x, y, z, w } = turn;
    const f = bound.forward;
    const t = {
      x: 2 * (y * f.z - z * f.y),
      y: 2 * (z * f.x - x * f.z),
      z: 2 * (x * f.y - y * f.x),
    };
    const turned = {
      x: f.x + w * t.x + (y * t.z - z * t.y),
      y: f.y + w * t.y + (z * t.x - x * t.z),
      z: f.z + w * t.z + (x * t.y - y * t.x),
    };
    const aimed = transformDirection(mountWorld, turned);
    const toward = {
      x: target.x - pivotWorld.x,
      y: target.y - pivotWorld.y,
      z: target.z - pivotWorld.z,
    };
    const cos =
      (aimed.x * toward.x + aimed.y * toward.y + aimed.z * toward.z) /
      (Math.hypot(aimed.x, aimed.y, aimed.z) * Math.hypot(toward.x, toward.y, toward.z));
    assert.ok(cos > 1 - 1e-9, `turn ${index} misses by ${Math.acos(Math.min(1, cos))} rad`);
  }
});

test('weapon edges are measured on the vertices bound to their bone alone', () => {
  const { body, skin, requests, edges } = vectors.boneEdges;
  const measured = measureBoneEdges(body, (bone) => skin[bone], requests);
  assert.deepEqual(Object.keys(measured), Object.keys(edges));
  near(measured, edges, 'edges');
});

test("Lite's own matrices place a socketed shape where the rig says", () => {
  const { boneWorld, placement } = vectors.boneSpace;
  const turn = {};
  setYawPitchRoll(
    { set: (x, y, z, w) => Object.assign(turn, { x, y, z, w }) },
    placement.yaw,
    placement.pitch,
    placement.roll,
  );
  const { center: c, size: s } = placement;
  const local = liteCompose(c.x, c.y, c.z, turn.x, turn.y, turn.z, turn.w, s.x, s.y, s.z);
  near(liteMultiply(boneWorld, local), vectors.boneSpace.socketWorld, 'lite socket');
});

test('Lite turns a sprite in the screen plane from the right toward the top, as the contract says', () => {
  // Where a unit quaternion carries a vector: q v q*.
  const turned = ({ x, y, z, w }, v) => {
    const t = {
      x: 2 * (y * v.z - z * v.y),
      y: 2 * (z * v.x - x * v.z),
      z: 2 * (x * v.y - y * v.x),
    };
    return {
      x: v.x + w * t.x + (y * t.z - z * t.y),
      y: v.y + w * t.y + (z * t.x - x * t.z),
      z: v.z + w * t.z + (x * t.y - y * t.x),
    };
  };
  for (const view of [
    { x: 0, y: 0, z: 1 },
    { x: 0.6, y: -0.5, z: -0.7 },
  ]) {
    const turn = {};
    const target = { set: (x, y, z, w) => Object.assign(turn, { x, y, z, w }) };
    setScreenFacing(target, view.x, view.y, view.z, 0);
    const right = turned(turn, { x: 1, y: 0, z: 0 });
    const top = turned(turn, { x: 0, y: 1, z: 0 });
    setScreenFacing(target, view.x, view.y, view.z, Math.PI / 2);
    // A quarter turn lays the quad's right along the screen's top.
    near(turned(turn, { x: 1, y: 0, z: 0 }), top, 'quarter turn');
    // The screen's right is level and to the right of the view.
    assert.ok(Math.abs(right.y) < 1e-9);
    assert.ok(view.z * right.x - view.x * right.z > 0);
    assert.ok(top.y > 0);
  }
});

test('Lite reads a skin and its inverse bind matrices from the file', () => {
  const file = readFileSync(
    new URL(
      '../../../public/assets/raid/characters/hof/turrets/hof-default-gun.glb',
      import.meta.url,
    ),
  );
  const skins = readSkins(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
  assert.ok(skins.length > 0);
  const skin = skins[0];
  assert.ok(skin.joints.includes('TRbody'));
  assert.equal(skin.inverseBinds.length, skin.joints.length);
  const unit = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const [joint, inverse] of skin.inverseBinds.entries())
    near(multiplyMat4(skin.binds[joint], inverse), unit, skin.joints[joint]);
  assert.deepEqual(readSkins(new ArrayBuffer(8)), []);
});
