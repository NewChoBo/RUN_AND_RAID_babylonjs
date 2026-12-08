import { t } from '#content/locales/locale.ts';
import {
  behindHero,
  clampPitch,
  initialPitch,
  thirdPersonDirection,
} from '#presentation/third-person/camera.ts';
import { devicePreferences } from '../../platform/browser/device/preferences.ts';
import { uiButton } from '../../ui/elements.ts';
import type { FieldCombatMode } from '../combat/field-combat-mode.ts';

export const createThirdPersonControls: FieldCombatMode['controls'] = (
  surface,
  signal,
  enabled,
  aimShot,
  releaseInput,
  initialHeading = 0,
) => {
  let yaw = initialHeading;
  let pitch = initialPitch;
  let pressed: ReturnType<typeof aimShot>;
  let state: 'free' | 'requesting' | 'locked' | 'local' | 'touch' = matchMedia('(pointer: coarse)')
    .matches
    ? 'touch'
    : 'free';
  let pending = false;
  let leftNativeLock = -Infinity;
  let lastMouse: { x: number; y: number } | undefined;
  let drag: { id: number; x: number; y: number } | undefined;
  const reticle = document.createElement('span');
  reticle.className = 'field-reticle';
  reticle.setAttribute('aria-hidden', 'true');
  const enter = uiButton(t('thirdPerson', 'enter'), { action: capture });
  enter.classList.add('tps-enter');
  reticle.hidden = enter.hidden = true;
  surface.parentElement?.append(reticle, enter);
  const ownsLock = () => document.pointerLockElement === surface;
  const playing = () => state === 'locked' || state === 'local' || state === 'touch';
  function refresh() {
    const ready = enabled();
    reticle.hidden = !ready || !playing();
    enter.hidden = !ready || state !== 'free';
    surface.classList.toggle('tps-free-look', ready && state === 'local');
  }
  function turn(dx: number, dy: number) {
    const scale = 0.0032 * devicePreferences.get().sensitivity;
    yaw += dx * scale;
    pitch = clampPitch(pitch - dy * scale);
  }
  function attack() {
    if (playing() && enabled()) pressed = aimShot();
  }
  function clear() {
    pressed = undefined;
    lastMouse = undefined;
    if (state === 'locked') leftNativeLock = performance.now();
    if (drag && surface.hasPointerCapture(drag.id)) surface.releasePointerCapture(drag.id);
    drag = undefined;
    if (state !== 'touch') state = 'free';
    if (ownsLock()) document.exitPointerLock();
    releaseInput();
    refresh();
  }
  function denied() {
    pending = false;
    if (state !== 'requesting' || signal.aborted) return;
    // Browsers can reject recapture immediately after the user unlocks with Escape.
    state = enabled() && performance.now() - leftNativeLock > 1500 ? 'local' : 'free';
    refresh();
  }
  function capture() {
    if (!enabled() || pending || playing()) return;
    surface.querySelector('canvas')?.focus({ preventScroll: true });
    if (!surface.requestPointerLock || !devicePreferences.get().pointerLock) {
      state = 'local';
      refresh();
      return;
    }
    state = 'requesting';
    pending = true;
    refresh();
    try {
      surface.requestPointerLock()?.then(() => {
        if ((signal.aborted || state === 'free') && ownsLock()) document.exitPointerLock();
      }, denied);
    } catch {
      denied();
    }
  }

  document.addEventListener(
    'pointerlockchange',
    () => {
      pending = false;
      if (ownsLock()) {
        if ((state !== 'requesting' && state !== 'locked') || !enabled()) {
          clear();
          return;
        }
        state = 'locked';
        refresh();
      } else if (state === 'locked') clear();
    },
    { signal },
  );
  document.addEventListener('pointerlockerror', denied, { signal });
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.code !== 'Escape' || state === 'free' || state === 'touch' || event.repeat) return;
      event.preventDefault();
      clear();
    },
    { signal },
  );
  document.addEventListener(
    'mousemove',
    (event) => {
      if (!enabled()) return;
      const local =
        state === 'local' && event.target instanceof Node && surface.contains(event.target);
      if (state !== 'locked' && !local) {
        lastMouse = undefined;
        return;
      }
      const dx = event.movementX || (local && lastMouse ? event.clientX - lastMouse.x : 0);
      const dy = event.movementY || (local && lastMouse ? event.clientY - lastMouse.y : 0);
      lastMouse = { x: event.clientX, y: event.clientY };
      const limit = (delta: number) => Math.max(-250, Math.min(250, delta));
      turn(limit(dx), limit(dy));
    },
    { signal },
  );
  surface.addEventListener(
    'pointerdown',
    (event) => {
      if (!enabled()) return;
      if (event.pointerType === 'mouse') {
        if (event.button !== 0) return;
        if (state === 'locked' || state === 'local') attack();
        else {
          if (state === 'touch') state = 'free';
          capture();
        }
        return;
      }
      if (state !== 'touch') {
        clear();
        state = 'touch';
        refresh();
      }
      const bounds = surface.getBoundingClientRect();
      if (drag || event.clientX < bounds.left + bounds.width / 2) return;
      event.preventDefault();
      surface.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    },
    { signal },
  );
  surface.addEventListener(
    'pointermove',
    (event) => {
      if (drag?.id !== event.pointerId || !enabled()) return;
      turn(event.clientX - drag.x, event.clientY - drag.y);
      drag.x = event.clientX;
      drag.y = event.clientY;
    },
    { signal },
  );
  const endDrag = (event: PointerEvent) => {
    if (drag?.id === event.pointerId) drag = undefined;
  };
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    surface.addEventListener(name, endDrag, { signal });
  surface.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
  return {
    playing,
    refresh,
    clear,
    attack,
    heading: () => yaw,
    look: () => behindHero(yaw, pitch),
    direction: (right, forward) => thirdPersonDirection(right, forward, yaw),
    takeAttack() {
      const shot = pressed;
      pressed = undefined;
      return shot;
    },
  };
};
