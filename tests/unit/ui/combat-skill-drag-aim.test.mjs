import assert from 'node:assert/strict';
import test from 'node:test';
import { AIM_CONTROLS } from '../../../src/content/combat/aim-controls.ts';
import { t } from '../../../src/content/locales/locale.ts';
import { createSkillDragAim } from '../../../src/features/combat/aim/skill-drag-aim.ts';
import { createCombatSkillGestures } from '../../../src/ui/combat-skill-gestures.ts';
import {
  createPreferences,
  sanitizePreferences,
  STORAGE_KEY,
} from '../../../src/platform/browser/device/preferences.ts';

const width = 60;
const travel = width * AIM_CONTROLS.dragAimTravel;
const origin = { x: 0, z: 0 };

/** A field with one enemy up the screen, whose skills are a target Q and a placed W. */
function mountDragAim(overrides = {}) {
  const log = { casts: [], shown: [], feedback: [] };
  let enemies = [{ id: 7, x: 0, z: 5 }];
  let status = 'ready';
  let links;
  const drag = createSkillDragAim({
    enabled: () => true,
    kind: (skill) => ['target', 'field', 'direction', 'pulse'][skill],
    origin: () => origin,
    facing: () => 0,
    range: () => 8,
    candidates: () => enemies,
    direction: (right, up) => ({ x: right, z: up }),
    canPress: () => true,
    inspect: (skill, { point, target }) => ({
      kind: ['target', 'field', 'direction', 'pulse'][skill],
      status: skill === 0 && target === undefined ? 'needTarget' : status,
      origin,
      point,
      target,
      range: 8,
      radius: 0,
      distance: null,
      ...(skill === 3 && links && { links }),
    }),
    show: (aim) => log.shown.push(aim && aim.status),
    cast(skill, request) {
      log.casts.push({ skill, ...request });
      return true;
    },
    feedback: (text) => log.feedback.push(text),
    ...overrides,
  });
  return {
    drag,
    log,
    clearEnemies: () => (enemies = []),
    setStatus: (next) => (status = next),
    setLinks: (next) => (links = next),
  };
}

test('an instant chain held down shows its links until it is lifted', () => {
  const { drag, log, setLinks } = mountDragAim();
  // An instant skill with nothing to preview shows no guide while held.
  drag.stick(3);
  assert.deepEqual(log.shown, []);
  drag.tap(3);
  assert.equal(log.casts.length, 1);
  // A chain shows where it would leap as soon as it is held, and keeps it there while held.
  setLinks([{ from: origin, to: { x: 0, z: 3 }, strikes: true }]);
  const stick = drag.stick(3);
  assert.equal(log.shown.at(-1), 'ready');
  assert.equal(drag.aiming, true);
  drag.refresh();
  assert.equal(log.shown.at(-1), 'ready');
  // Lifted on the button it casts and the guide goes; slid off and cancelled, it only goes.
  drag.tap(3);
  assert.equal(log.casts.length, 2);
  assert.equal(log.shown.at(-1), null);
  assert.equal(drag.aiming, false);
  drag.stick(3);
  stick.cancel();
  assert.equal(log.shown.at(-1), null);
  assert.equal(log.casts.length, 2);
});

test('a stick dragged out and brought back to the centre casts nothing', () => {
  const { drag, log } = mountDragAim();
  const stick = drag.stick(1);
  assert.equal(stick.move(2, 1, width), null);
  assert.equal(drag.aiming, false);
  assert.deepEqual(stick.move(0, -travel, width), { x: 0, y: -travel });
  assert.equal(drag.aiming, true);
  assert.equal(log.shown.at(-1), 'ready');
  // Back inside the dead zone: the guide goes and a release there is a cancel.
  assert.equal(stick.move(1, -2, width), null);
  assert.equal(log.shown.at(-1), null);
  stick.release(1, -2, width);
  assert.deepEqual(log.casts, []);
  assert.deepEqual(log.feedback, []);
  assert.equal(drag.aiming, false);
  // Released out of the dead zone it casts, as far as it was tilted.
  stick.move(0, -travel, width);
  stick.release(0, -travel, width);
  assert.equal(log.casts.length, 1);
  assert.equal(log.casts[0].skill, 1);
  assert.ok(Math.abs(log.casts[0].point.z - 8) < 1e-9);
  assert.equal(log.shown.at(-1), null);
  // Released over the cancel zone, or interrupted: nothing.
  stick.move(0, -travel, width);
  stick.cancel();
  assert.equal(log.casts.length, 1);
  assert.equal(drag.aiming, false);
});

test('a tap casts at the dragged target, and says so when a placed skill has no one to land on', () => {
  const { drag, log, clearEnemies } = mountDragAim();
  const stick = drag.stick(0);
  stick.move(0, -travel, width);
  stick.release(0, -travel, width);
  drag.tap(1);
  assert.deepEqual(
    log.casts.map(({ skill, target, point }) => [skill, target, point]),
    [
      [0, 7, null],
      [1, undefined, { x: 0, z: 5 }],
    ],
  );
  clearEnemies();
  drag.tap(1);
  drag.tap(0);
  assert.equal(log.casts.length, 2);
  assert.deepEqual(log.feedback, [t('aim', 'noTarget'), t('aim', 'noTarget')]);
  // A dragged target skill with no one that way does not cast either.
  stick.move(travel, 0, width);
  stick.release(travel, 0, width);
  assert.equal(log.casts.length, 2);
  assert.equal(log.feedback.length, 3);
  // A direction skill still fires where the hero faces, and an instant one's stick never moves.
  drag.tap(2);
  assert.ok(Math.abs(log.casts[2].point.z - 8) < 1e-9);
  assert.equal(drag.stick(3).move(0, -travel, width), null);
  drag.tap(3);
  assert.deepEqual(log.casts[3], { skill: 3, point: null });
});

test('a press the match would hold goes out, and one it would refuse does not', () => {
  let pressable = true;
  const { drag, log, setStatus } = mountDragAim({ canPress: () => pressable });
  // Cooling for a moment more: the preview is unavailable, the match buffers the press.
  setStatus('unavailable');
  drag.tap(1);
  assert.equal(log.casts.length, 1);
  setStatus('invalidGround');
  drag.tap(1);
  assert.equal(log.casts.length, 1);
  assert.deepEqual(log.feedback, [t('aim', 'invalidGround')]);
  setStatus('ready');
  pressable = false;
  drag.tap(1);
  const stick = drag.stick(1);
  stick.move(0, -travel, width);
  stick.release(0, -travel, width);
  assert.equal(log.casts.length, 1);
});

/** A skill button as the gestures read it, and the cancel zone at the top of the screen. */
function mountButton(t) {
  const node = () => ({
    dataset: {},
    hidden: false,
    style: { values: {}, setProperty() {}, removeProperty() {} },
    setAttribute() {},
    removeAttribute() {},
    toggleAttribute(name, on) {
      this[name] = on;
    },
  });
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: node, elementFromPoint: () => button },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
  });
  const button = {
    ...node(),
    disabled: false,
    offsetWidth: width,
    offsetLeft: 0,
    offsetTop: 0,
    before() {},
    contains: (other) => other === button,
    setPointerCapture(id) {
      this.captured = id;
    },
    hasPointerCapture(id) {
      return this.captured === id;
    },
    releasePointerCapture() {
      this.captured = undefined;
    },
  };
  const gestures = createCombatSkillGestures(12, () => true, { travel: 0.75 });
  const touch = (type, x, y) =>
    button['onpointer' + type]({
      button: 0,
      pointerId: 4,
      clientX: x,
      clientY: y,
      preventDefault() {},
    });
  return { button, gestures, touch };
}

test('a held button is a stick: a still press taps, a drag releases wherever it is let go', (t) => {
  const { button, gestures, touch } = mountButton(t);
  const calls = [];
  let stick = true;
  gestures.bind(button, 'q', {
    tap: () => calls.push('tap'),
    dragOut: () => calls.push('dragOut'),
    activate: () => calls.push('activate'),
    stick: () =>
      stick
        ? {
            move: (dx, dy) => (Math.hypot(dx, dy) > 10 ? { x: dx, y: dy } : null),
            release: (dx, dy) => calls.push(['release', dx, dy]),
            cancel: () => calls.push('cancel'),
          }
        : undefined,
  });
  touch('down', 300, 300);
  touch('move', 303, 300);
  assert.equal(gestures.aiming(), false);
  touch('up', 303, 300);
  assert.deepEqual(calls, ['tap']);

  touch('down', 300, 300);
  touch('move', 300, 260);
  assert.equal(gestures.aiming(), true);
  assert.equal(button.dataset.stick, 'aim');
  // Back at the centre the button shows the cancel, and the release reports where it was let go.
  touch('move', 301, 300);
  assert.equal(button.dataset.stick, 'cancel');
  touch('up', 301, 300);
  assert.deepEqual(calls.at(-1), ['release', 1, 0]);
  assert.equal(button.dataset.stick, undefined);

  // Far across the screen it still casts: there is no zone to drop it on.
  touch('down', 300, 300);
  touch('move', 130, 30);
  touch('up', 130, 30);
  assert.deepEqual(calls.at(-1), ['release', -170, -270]);

  // A drag that is interrupted is cancelled.
  touch('down', 300, 300);
  touch('move', 300, 250);
  gestures.end();
  assert.equal(calls.filter((call) => call === 'cancel').length, 1);
  assert.equal(gestures.aiming(), false);

  // Without a stick the button keeps its tap and its drag-out.
  stick = false;
  calls.length = 0;
  touch('down', 300, 300);
  touch('move', 300, 250);
  touch('up', 300, 250);
  assert.deepEqual(calls, []);
});

test('skill aim defaults to the aim pad and keeps a chosen drag aim across sessions', () => {
  const values = new Map([[STORAGE_KEY, JSON.stringify({ version: 12, raidSkillSize: 125 })]]);
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  const controls = createPreferences(storage);
  assert.equal(controls.get().skillAim, 'pad');
  controls.set({ ...controls.get(), skillAim: 'drag' });
  const reloaded = createPreferences(storage);
  assert.equal(reloaded.get().skillAim, 'drag');
  assert.equal(reloaded.get().raidSkillSize, 125);
  for (const saved of [undefined, 'stick', 1, null])
    assert.equal(sanitizePreferences({ skillAim: saved }).skillAim, 'pad');
});
