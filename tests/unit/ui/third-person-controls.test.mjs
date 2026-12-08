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
    surface.dispatchEvent(
      Object.assign(new Event('pointerdown'), { button, pointerType: 'mouse' }),
    );
  const escape = () =>
    window.dispatchEvent(
      Object.assign(new Event('keydown', { cancelable: true }), { code: 'Escape' }),
    );
  const lock = () => {
    document.pointerLockElement = surface;
    document.dispatchEvent(new Event('pointerlockchange'));
  };
  return { view, surface, click, escape, lock, shot, document, releases: () => releases };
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
