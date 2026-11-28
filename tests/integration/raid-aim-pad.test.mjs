import assert from 'node:assert/strict';
import test from 'node:test';
import { RaidAimPad } from '../../src/ui/raid-aim-pad.ts';

// Supply pointer capture and hit testing without a game renderer.
function mountPad(t, actions) {
  const nodes = [];
  let inside = true;
  const document = {
    createElement() {
      const node = {
        dataset: {},
        style: { setProperty() {} },
        classList: { toggle() {} },
        append() {},
        setAttribute() {},
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 100 }),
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
        contains(element) {
          return this === element;
        },
      };
      nodes.push(node);
      return node;
    },
    elementFromPoint: () => (inside ? surface : null),
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: document });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
  });
  const pad = new RaidAimPad({ append() {} }, actions, () => {});
  const surface = nodes.find((node) => node.className === 'raid-aim-pad');
  const touch = (type, id, x = 80, onPad = true) => {
    inside = onPad;
    surface['on' + type]({
      button: 0,
      pointerId: id,
      clientX: x,
      clientY: 60,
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
  touch('pointerup', 2, 180, false);
  touch('pointerdown', 3);
  touch('pointercancel', 3);
  touch('pointerdown', 4);
  surface.releasePointerCapture(4);
  touch('pointerup', 4, 180);
  pad.open(2, 'Other skill', 'target');
  assert.equal(pad.skill, 1);
  assert.equal(drops.length, 1);
  assert.equal(clears, 0);
  accepted = true;
  touch('pointerdown', 5);
  touch('pointerup', 5, 180);
  assert.deepEqual(drops[1], { dx: 1, dz: -0 });
  assert.equal(pad.skill, null);
  assert.equal(surface.captured, undefined);
  assert.equal(clears, 1);
});
