import assert from 'node:assert/strict';
import test from 'node:test';
import { AimPad, aimFeedback, missedAimTarget } from '../../../src/features/combat/aim/aim-pad.ts';

// Supply pointer capture and separate viewport/pad bounds without a game renderer.
function mountPad(t, actions) {
  const nodes = [];
  const document = {
    createElement() {
      const node = {
        dataset: {},
        style: { setProperty() {} },
        classList: { toggle() {} },
        append() {},
        setAttribute() {},
        getBoundingClientRect() {
          return this.className?.includes('combat-aim-pad')
            ? { left: 120, top: 55, width: 70, height: 40, right: 190, bottom: 95 }
            : { left: 0, top: 0, width: 200, height: 100, right: 200, bottom: 100 };
        },
        offsetWidth: 100,
        setPointerCapture(id) {
          this.captured = id;
        },
        hasPointerCapture(id) {
          return this.captured === id;
        },
        releasePointerCapture(id) {
          this.captured = undefined;
          this.onlostpointercapture({ pointerId: id });
        },
      };
      nodes.push(node);
      return node;
    },
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: document });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
  });
  const pad = new AimPad({ append() {} }, actions, () => {});
  const surface = nodes.find((node) => node.className?.includes('combat-aim-pad'));
  const touch = (type, id, x = 150, y = 70) => {
    surface['on' + type]({
      button: 0,
      pointerId: id,
      clientX: x,
      clientY: y,
      preventDefault() {},
    });
  };
  return { pad, surface, touch };
}

test('armed touch aim survives invalid releases and lost contacts until a cast succeeds', (t) => {
  const drops = [];
  let accepted = false,
    clears = 0;
  const { pad, surface, touch } = mountPad(t, {
    aimSensitivity: () => 1,
    clearPreview: () => clears++,
    preview: (_skill, point) => ({
      kind: 'direction',
      status: point.dx || point.dz ? 'ready' : 'needDirection',
      range: 10,
      radius: 0,
      distance: null,
    }),
    drop: (_skill, direction) => {
      drops.push(direction);
      return accepted;
    },
  });
  pad.open(1, 'Shot', 'direction');
  touch('pointerdown', 1);
  touch('pointerup', 1); // No direction.
  assert.deepEqual(drops, [{ dx: 0, dz: 0 }]);
  assert.equal(pad.skill, 1);
  touch('pointerdown', 2);
  touch('pointerup', 2, 99); // Rejected cast from the left half keeps the skill armed.
  touch('pointerdown', 3);
  touch('pointercancel', 3);
  touch('pointerdown', 4);
  surface.releasePointerCapture(4);
  touch('pointerup', 4, 180);
  pad.open(2, 'Other skill', 'target');
  assert.equal(pad.skill, 1);
  assert.deepEqual(drops[1], { dx: -1, dz: -0 });
  assert.equal(drops.length, 2);
  assert.equal(clears, 0);
  accepted = true;
  touch('pointerdown', 5);
  touch('pointerup', 5, 199); // Accepted release outside the pad.
  touch('pointerup', 5, 199);
  assert.deepEqual(drops[2], { dx: 1, dz: -0 });
  assert.equal(drops.length, 3);
  assert.equal(pad.skill, null);
  assert.equal(surface.captured, undefined);
  assert.equal(clears, 1);
});

test('ground aim casts at its visible range limit from a release above the pad', (t) => {
  const rim = { clientX: 100, clientY: 22 };
  const drops = [];
  const { pad, touch } = mountPad(t, {
    aimSensitivity: () => 1,
    clearPreview() {},
    preview: (_skill, point) => ({
      kind: 'field',
      status: 'ready',
      range: 10,
      radius: 4,
      distance: 10,
      ...(point.clientY < rim.clientY && { limitedCursor: rim }),
    }),
    drop: (_skill, point) => {
      drops.push(point);
      return true;
    },
  });
  pad.open(1, 'Field', 'field');
  touch('pointerdown', 1);
  touch('pointerup', 1, 150, 3);
  assert.deepEqual(drops, [rim]);
  assert.equal(pad.skill, null);
});

test('target aim forwards releases outside either side of the pad', (t) => {
  const drops = [];
  const { pad, touch } = mountPad(t, {
    aimSensitivity: () => 1,
    clearPreview() {},
    preview: () => ({ kind: 'target', status: 'needTarget', range: 10, radius: 0, distance: null }),
    drop: (_skill, point) => {
      drops.push(point);
      return true;
    },
  });
  pad.open(1, 'Target', 'target');
  touch('pointerdown', 1);
  touch('pointerup', 1, 197);
  assert.equal(pad.skill, null);
  pad.open(1, 'Target', 'target');
  touch('pointerdown', 2);
  touch('pointerup', 2, 29);
  assert.deepEqual(drops, [
    { clientX: 199, clientY: 50 },
    { clientX: 0, clientY: 50 },
  ]);
  assert.equal(pad.skill, null);
});

test('only target and ward skills cancel when their target is missed or out of range', () => {
  for (const kind of ['target', 'ward']) {
    assert.equal(missedAimTarget({ kind, status: 'needTarget' }), true);
    assert.equal(missedAimTarget({ kind, status: 'outOfRange' }), true);
    assert.equal(missedAimTarget({ kind, status: 'ready' }), false);
  }
  assert.equal(missedAimTarget({ kind: 'field', status: 'outOfRange' }), false);
  assert.equal(missedAimTarget({ kind: 'direction', status: 'needDirection' }), false);
});

test('the shared readout uses the target label supplied by its mode', () => {
  const feedback = aimFeedback({
    kind: 'target',
    status: 'ready',
    range: 10,
    radius: 0,
    distance: 5,
    targetLabel: 'Test NPC',
  });
  assert.match(feedback.state, /Test NPC/);
});
test('terrain readout includes effective projectile reach for one lane or a split volley', () => {
  const aim = { kind: 'direction', status: 'ready', range: 20, radius: 1.5, distance: 20 };
  assert.match(aimFeedback({ ...aim, flightDistances: [2.426] }).metrics, /2\.4/);
  assert.match(aimFeedback({ ...aim, flightDistances: [2.426, 14.98, 20] }).metrics, /2\.4.+20\.0/);
  assert.equal(aimFeedback({ ...aim, flightDistances: [20] }).metrics, aimFeedback(aim).metrics);
});
