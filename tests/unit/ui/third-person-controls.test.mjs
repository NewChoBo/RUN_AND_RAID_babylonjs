import assert from 'node:assert/strict';
import test from 'node:test';
import { createThirdPersonControls } from '../../../src/features/third-person/third-person-controls.ts';

function controls(t) {
  class Surface extends EventTarget {
    classList = { add() {}, toggle() {} };
    setAttribute() {}
    after() {}
    querySelector() {
      return null;
    }
  }
  const surface = new Surface();
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), {
    createElement: () => new Surface(),
    exitPointerLock() {
      this.pointerLockElement = null;
    },
  });
  for (const [key, value] of Object.entries({
    window,
    document,
    matchMedia: () => ({ matches: false }),
  })) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => (saved ? Object.defineProperty(globalThis, key, saved) : delete globalThis[key]));
  }
  const lifetime = new AbortController();
  t.after(() => lifetime.abort());
  let releases = 0;
  const shot = { facing: 0.5, slope: -0.2 };
  const view = createThirdPersonControls(
    surface,
    lifetime.signal,
    () => true,
    () => shot,
    () => releases++,
  );
  const click = (button = 0) =>
    surface.dispatchEvent(Object.assign(new Event('mousedown'), { button }));
  const escape = () =>
    window.dispatchEvent(
      Object.assign(new Event('keydown', { cancelable: true }), { code: 'Escape' }),
    );
  const lock = () => {
    document.pointerLockElement = surface;
    document.dispatchEvent(new Event('pointerlockchange'));
  };
  return { view, surface, click, escape, lock, shot, document, window, releases: () => releases };
}

test('first click captures only, the next fires once, and losing capture clears a queued attack', (t) => {
  const { view, surface, click, escape, lock, shot, document, releases } = controls(t);
  let requests = 0;
  surface.requestPointerLock = () => {
    requests++;
  };
  click(2);
  assert.equal(requests, 0);
  click();
  assert.equal(requests, 1);
  assert.equal(view.playing(), false);
  lock();
  assert.equal(view.playing(), true);
  assert.equal(view.takeAttack(), undefined);
  click();
  assert.deepEqual(view.takeAttack(), shot);
  assert.equal(view.takeAttack(), undefined);
  click();
  document.pointerLockElement = null;
  document.dispatchEvent(new Event('pointerlockchange'));
  assert.equal(releases(), 1);
  assert.equal(view.playing(), false);
  assert.equal(view.takeAttack(), undefined);
  click();
  document.dispatchEvent(new Event('pointerlockerror'));
  assert.equal(view.playing(), false, 'post-Escape denial leaves the cursor free');
  assert.equal(escape(), true, 'released mode leaves Escape to the settings shortcut');
});

test('right mouse aims while left fires, then releases even away from the field', (t) => {
  const { view, click, window, shot } = controls(t);
  click();
  const hip = view.look().camera({ x: 0, z: 0 }, 1.8, 0);
  click(2);
  assert.equal(Math.hypot(...Object.values(view.direction(1, 1))), 0.58);
  assert.ok(view.look().camera({ x: 0, z: 0 }, 1.8, 0).eye.z > hip.eye.z);
  click();
  assert.deepEqual(view.takeAttack(), shot);
  window.dispatchEvent(Object.assign(new Event('mouseup'), { button: 2 }));
  assert.equal(Math.hypot(...Object.values(view.direction(1, 1))), 1);
});

test('turns towards travel in hip mode and towards the aim while strafing', (t) => {
  const { view, click } = controls(t);
  click();
  const left = view.direction(-1, 0);
  const firstTurn = view.heading(left, false);
  assert.ok(firstTurn < 0 && firstTurn > -Math.PI / 2);
  for (let i = 0; i < 4; i++) view.heading(left, false);
  assert.equal(view.heading(left, false), -Math.PI / 2);
  click(2);
  const returnTurn = view.heading(left, false);
  assert.ok(returnTurn > -Math.PI / 2 && returnTurn < 0);
  for (let i = 0; i < 4; i++) view.heading(left, false);
  assert.equal(view.heading(left, false), 0);
});

test('the first locked mouse delta applies immediately and ADS scales each delta', (t) => {
  const { view, surface, click, lock, document } = controls(t);
  surface.requestPointerLock = () => {};
  const at = { x: 0, z: 0 };
  const yaw = () => {
    const { eye, look } = view.look().camera(at, 1.8, 0);
    return Math.atan2(look.x - eye.x, look.z - eye.z);
  };
  const move = () =>
    document.dispatchEvent(
      Object.assign(new Event('mousemove'), {
        movementX: 40,
        movementY: 0,
        clientX: 0,
        clientY: 0,
      }),
    );
  click();
  lock();
  move();
  const hip = yaw();
  assert.ok(hip > 0);
  click(2);
  move();
  assert.ok(Math.abs((yaw() - hip) / hip - 0.55) < 1e-8);
});

test('Escape cancels pending capture and invalidates a late success', (t) => {
  const { view, surface, click, escape, lock, document } = controls(t);
  surface.requestPointerLock = () => {};
  click();
  assert.equal(escape(), false);
  lock();
  assert.equal(document.pointerLockElement, null);
  assert.equal(view.playing(), false);
  assert.equal(view.takeAttack(), undefined);
});

test('when native locking is unavailable, capture and Escape still gate every attack', (t) => {
  const { view, click, escape, shot } = controls(t);
  click();
  assert.equal(view.playing(), true);
  assert.equal(view.takeAttack(), undefined);
  click();
  assert.deepEqual(view.takeAttack(), shot);
  assert.equal(escape(), false);
  view.attack();
  assert.equal(view.playing(), false);
  assert.equal(view.takeAttack(), undefined);
});

test('the wheel pulls the camera in and pushes it out within its range', (t) => {
  const { view, surface } = controls(t);
  const behind = () => -view.look().camera({ x: 0, z: 0 }, 1.8, 0).eye.z;
  const usual = behind();
  const wheel = (deltaY) =>
    surface.dispatchEvent(Object.assign(new Event('wheel', { cancelable: true }), { deltaY }));
  wheel(-400);
  assert.ok(behind() < usual);
  for (let i = 0; i < 40; i++) wheel(400);
  const farthest = behind();
  assert.ok(farthest > usual * 1.7 && farthest < usual * 1.85, `${farthest} of ${usual}`);
});
