import assert from 'node:assert/strict';
import test from 'node:test';
import { AIM_CONTROLS } from '../../../src/content/combat/aim-controls.ts';
import {
  aimCandidates,
  createDragAim,
  readAimStick,
  smartCastRequest,
  stickAimRequest,
} from '../../../src/presentation/combat/aim/drag-aim.ts';
import { quarterDirection } from '../../../src/presentation/terrain/quarter-view.ts';

const width = 60;
const dead = width * AIM_CONTROLS.dragAimDeadZone;
const travel = width * AIM_CONTROLS.dragAimTravel;
const origin = { x: 2, z: 3 };
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual}`);

test('a stick inside the dead zone aims nothing, and its tilt runs from the zone to full travel', () => {
  assert.equal(readAimStick(0, 0, width), null);
  assert.equal(readAimStick(dead, 0, width), null);
  assert.equal(readAimStick(0, -dead * 0.9, width), null);
  const half = readAimStick((dead + travel) / 2, 0, width);
  near(half.tilt, 0.5);
  near(half.right, 1);
  near(half.up, 0);
  // Past full travel the thumb stays on the ring and the direction is kept.
  const far = readAimStick(0, -travel * 3, width);
  near(far.tilt, 1);
  near(far.up, 1);
  near(far.thumbY, -travel);
  near(far.thumbX, 0);
});

test('a placed skill lands as far along the stick as it is tilted, a direction skill at full range', () => {
  const stick = readAimStick((dead + travel) / 2, 0, width);
  const right = { x: 1, z: 0 };
  const placed = stickAimRequest('field', stick, right, origin, 8, []);
  near(placed.point.x, origin.x + 4);
  near(placed.point.z, origin.z);
  assert.equal(placed.target, undefined);
  const leap = stickAimRequest(
    'leap',
    readAimStick(0, -travel, width),
    { x: 0, z: 1 },
    origin,
    8,
    [],
  );
  near(leap.point.z, origin.z + 8);
  const shot = stickAimRequest('direction', stick, right, origin, 8, []);
  near(shot.point.x, origin.x + 8);
  assert.deepEqual(stickAimRequest('pulse', stick, right, origin, 8, []), { point: null });
});

test('the stick is read against the camera: the quarter view turns screen up into its own forward', () => {
  const stick = readAimStick(0, -travel, width);
  const forward = quarterDirection(stick.right, stick.up);
  near(Math.hypot(forward.x, forward.z), 1);
  const aim = stickAimRequest('field', stick, forward, origin, 6, []);
  near(aim.point.x, origin.x + forward.x * 6);
  near(aim.point.z, origin.z + forward.z * 6);
  assert.ok(forward.x > 0 && forward.z > 0);
});

test('a target skill takes the nearest candidate in the direction of the stick', () => {
  const stick = readAimStick(travel, 0, width);
  const candidates = [
    { id: 'behind', x: origin.x - 1, z: origin.z },
    { id: 'far', x: origin.x + 6, z: origin.z + 1 },
    { id: 'close', x: origin.x + 3, z: origin.z - 1 },
    { id: 'side', x: origin.x + 1, z: origin.z + 5 },
  ];
  const right = { x: 1, z: 0 };
  assert.deepEqual(stickAimRequest('target', stick, right, origin, 9, candidates), {
    point: null,
    target: 'close',
    focus: 'close',
  });
  // No one that way: nothing is targeted, and the caster is taken only where it is a candidate.
  const up = { x: 0, z: -1 };
  assert.equal(stickAimRequest('target', stick, up, origin, 9, candidates).target, undefined);
  const withSelf = [...candidates, { id: 'self', ...origin }];
  assert.equal(stickAimRequest('ward', stick, up, origin, 9, withSelf).target, 'self');
  assert.equal(stickAimRequest('ward', stick, right, origin, 9, withSelf).target, 'close');
  // A direction skill remembers whom it was fired at.
  assert.equal(stickAimRequest('direction', stick, right, origin, 9, candidates).focus, 'close');
});

test('a tap casts at the last target, then the nearest one, then where the hero faces', () => {
  const a = { id: 1, x: origin.x + 2, z: origin.z };
  const b = { id: 2, x: origin.x, z: origin.z + 5 };
  // 1. The last target, while it is still a candidate.
  assert.deepEqual(smartCastRequest('target', origin, 0, 9, [a, b], 2), {
    point: null,
    target: 2,
    focus: 2,
  });
  // 2. Otherwise the nearest candidate: the last target fell or left the range.
  assert.equal(smartCastRequest('target', origin, 0, 9, [a], 2).target, 1);
  assert.equal(smartCastRequest('target', origin, 0, 9, [a, b]).target, 1);
  assert.deepEqual(smartCastRequest('direction', origin, 0, 9, [a, b], 2).point, {
    x: b.x,
    z: b.z,
  });
  assert.deepEqual(smartCastRequest('field', origin, 0, 9, [a, b]), {
    point: { x: a.x, z: a.z },
    focus: 1,
  });
  // 3. With no one: a direction skill fires where the hero faces, the others do not cast.
  const facing = Math.PI / 2;
  const ahead = smartCastRequest('direction', origin, facing, 9, []);
  near(ahead.point.x, origin.x + 9);
  near(ahead.point.z, origin.z);
  assert.equal(ahead.focus, undefined);
  assert.equal(smartCastRequest('field', origin, facing, 9, []), null);
  assert.equal(smartCastRequest('leap', origin, facing, 9, []), null);
  assert.equal(smartCastRequest('target', origin, facing, 9, []), null);
  assert.equal(smartCastRequest('ward', origin, facing, 9, []), null);
  assert.deepEqual(smartCastRequest('pulse', origin, facing, 9, []), { point: null });
});

test('an ally skill taps the nearest ally before the caster itself', () => {
  const self = { id: 0, ...origin };
  const ally = { id: 3, x: origin.x + 4, z: origin.z };
  assert.equal(smartCastRequest('ward', origin, 0, 9, [self, ally]).target, 3);
  assert.equal(smartCastRequest('ward', origin, 0, 9, [self]).target, 0);
  // A direction skill has no bearing to itself.
  near(smartCastRequest('direction', origin, 0, 9, [self]).point.z, origin.z + 9);
});

test('candidates are what the skill can be cast on, or its side within range while its press is held', () => {
  const bodies = [
    { id: 0, ...origin, enemy: false },
    { id: 1, x: origin.x + 3, z: origin.z, enemy: true },
    { id: 2, x: origin.x + 30, z: origin.z, enemy: true },
    { id: 3, x: origin.x - 2, z: origin.z, enemy: false },
  ];
  const ids = (list) => list.map(({ id }) => id);
  assert.deepEqual(ids(aimCandidates('direction', origin, 9, bodies)), [1]);
  assert.deepEqual(ids(aimCandidates('field', origin, 9, bodies, () => true)), [1]);
  assert.deepEqual(ids(aimCandidates('target', origin, 9, bodies, (id) => id === 2)), [2]);
  assert.deepEqual(ids(aimCandidates('target', origin, 9, bodies)), [1]);
  assert.deepEqual(ids(aimCandidates('ward', origin, 9, bodies)), [0, 3]);
});

test('the last target belongs to the hero: a target dragged with one skill is what a tap of another takes', () => {
  const bodies = [
    { id: 'near', x: origin.x + 2, z: origin.z },
    { id: 'far', x: origin.x, z: origin.z + 6 },
  ];
  let alive = bodies;
  const aim = createDragAim({
    kind: (skill) => (skill === 3 ? 'field' : 'target'),
    origin: () => origin,
    facing: () => 0,
    range: () => 9,
    candidates: () => alive,
    direction: (right, up) => ({ x: right, z: up }),
  });
  assert.equal(aim.tap(1).target, 'near');
  // Q is dragged up the screen at the far target and cast.
  const dragged = aim.stick(0, readAimStick(0, -travel, width));
  assert.equal(dragged.target, 'far');
  assert.equal(aim.lastTarget, undefined);
  aim.remember(dragged);
  assert.equal(aim.lastTarget, 'far');
  // W and then a placed R are tapped: both take Q's target, not the nearer one.
  assert.equal(aim.tap(1).target, 'far');
  assert.deepEqual(aim.tap(3).point, { x: bodies[1].x, z: bodies[1].z });
  // A cast with no body in its aim keeps the last target.
  aim.remember({ point: { x: 0, z: 0 } });
  assert.equal(aim.lastTarget, 'far');
  alive = [bodies[0]];
  assert.equal(aim.tap(1).target, 'near');
  aim.forget();
  assert.equal(aim.lastTarget, undefined);
});
