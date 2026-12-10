import { t } from '#content/locales/locale.ts';
import {
  clampPitch,
  clampZoom,
  createThirdPersonCamera,
  initialPitch,
  thirdPersonDirection,
  type Shoulder,
} from '#presentation/third-person/camera.ts';
import { devicePreferences } from '../../platform/browser/device/preferences.ts';
import { uiButton } from '../../ui/elements.ts';
import type { FieldCombatMode } from '../combat/field-combat-mode.ts';

const adsSensitivity = 0.55;
const adsSpeed = 0.58;
const turnRate = 16;

export const createThirdPersonControls: FieldCombatMode['controls'] = (
  surface,
  signal,
  enabled,
  aimShot,
  releaseInput,
  initialHeading = 0,
  tickRate = 30,
) => {
  let yaw = initialHeading;
  let pitch = initialPitch;
  let facing = initialHeading;
  let shoulder: Shoulder = 1;
  let aiming = false;
  let rightHeld = false;
  // The wheel pulls the camera in or pushes it out; it lasts for the match.
  let zoom = 1;
  const look = createThirdPersonCamera();
  let pressed: ReturnType<typeof aimShot>;
  let state: 'free' | 'requesting' | 'locked' | 'local' | 'touch' = matchMedia('(pointer: coarse)')
    .matches
    ? 'touch'
    : 'free';
  let pending = false;
  let pointerIsMouse = true;
  let leftNativeLock = -Infinity;
  let lastMouse: { x: number; y: number } | undefined;
  let drag: { id: number; x: number; y: number } | undefined;
  const reticle = document.createElement('span');
  reticle.className = 'field-reticle';
  reticle.setAttribute('aria-hidden', 'true');
  const enter = uiButton(t('thirdPerson', 'enter'), { action: capture });
  enter.classList.add('tps-enter');
  const aimButton = uiButton(t('thirdPerson', 'preciseAim'), {
    variant: 'compact',
    action: () => {
      if (state === 'touch' && enabled()) setAiming(!aiming);
    },
  });
  aimButton.classList.add('tps-aim');
  aimButton.setAttribute('aria-pressed', 'false');
  reticle.hidden = enter.hidden = aimButton.hidden = true;
  surface.parentElement?.append(reticle, enter, aimButton);
  const ownsLock = () => document.pointerLockElement === surface;
  const playing = () => state === 'locked' || state === 'local' || state === 'touch';
  function refresh() {
    const ready = enabled();
    reticle.hidden = !ready || !playing();
    enter.hidden = !ready || state !== 'free';
    aimButton.hidden = !ready || state !== 'touch';
    surface.classList.toggle('tps-free-look', ready && state === 'local');
  }
  function setAiming(next: boolean) {
    if (aiming === next) return;
    aiming = next;
    reticle.classList.toggle('field-reticle--ads', aiming);
    aimButton.setAttribute('aria-pressed', String(aiming));
  }
  function turn(dx: number, dy: number) {
    const { invertLookY, sensitivity } = devicePreferences.get();
    const scale = 0.0032 * sensitivity * (aiming ? adsSensitivity : 1);
    yaw += dx * scale;
    pitch = clampPitch(pitch + dy * scale * (invertLookY ? 1 : -1));
  }
  function attack() {
    if (playing() && enabled()) pressed = aimShot();
  }
  function clear(keepMovement = false) {
    pressed = undefined;
    lastMouse = undefined;
    if (!keepMovement) rightHeld = false;
    setAiming(false);
    if (state === 'locked') leftNativeLock = performance.now();
    if (drag && surface.hasPointerCapture(drag.id)) surface.releasePointerCapture(drag.id);
    drag = undefined;
    if (state !== 'touch') state = 'free';
    if (ownsLock()) document.exitPointerLock();
    releaseInput(keepMovement);
    refresh();
  }
  function denied() {
    pending = false;
    if (state !== 'requesting' || signal.aborted) return;
    // Browsers can reject recapture immediately after the user unlocks with Escape.
    state = enabled() && performance.now() - leftNativeLock > 1500 ? 'local' : 'free';
    if (state === 'local') setAiming(rightHeld);
    refresh();
  }
  function capture() {
    if (!enabled() || pending || playing()) return;
    surface.querySelector('canvas')?.focus({ preventScroll: true });
    if (!surface.requestPointerLock || !devicePreferences.get().pointerLock) {
      state = 'local';
      setAiming(rightHeld);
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
        setAiming(rightHeld);
        refresh();
      } else if (state === 'locked') clear(true);
    },
    { signal },
  );
  document.addEventListener('pointerlockerror', denied, { signal });
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.repeat || event.defaultPrevented) return;
      if (event.code === 'Escape' && state !== 'free' && state !== 'touch') {
        event.preventDefault();
        clear(true);
      } else if (
        event.code === 'KeyV' &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        enabled() &&
        playing()
      ) {
        event.preventDefault();
        shoulder = shoulder === 1 ? -1 : 1;
      }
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
      const dx = local ? (lastMouse ? event.clientX - lastMouse.x : 0) : event.movementX;
      const dy = local ? (lastMouse ? event.clientY - lastMouse.y : 0) : event.movementY;
      lastMouse = { x: event.clientX, y: event.clientY };
      turn(dx, dy);
    },
    { signal },
  );
  surface.addEventListener(
    'mousedown',
    (event) => {
      if (!enabled() || !pointerIsMouse) return;
      if (event.button === 2) {
        rightHeld = true;
        if (state === 'locked' || state === 'local') setAiming(true);
        return;
      }
      if (event.button !== 0) return;
      if (state === 'locked' || state === 'local') attack();
      else {
        if (state === 'touch') state = 'free';
        capture();
      }
    },
    { signal },
  );
  window.addEventListener(
    'mouseup',
    (event) => {
      if (event.button !== 2) return;
      rightHeld = false;
      if (state !== 'touch') setAiming(false);
    },
    { signal },
  );
  surface.addEventListener(
    'pointerdown',
    (event) => {
      pointerIsMouse = event.pointerType === 'mouse';
      if (!enabled() || pointerIsMouse) return;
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
  surface.addEventListener(
    'wheel',
    (event) => {
      if (!enabled()) return;
      event.preventDefault();
      zoom = clampZoom(zoom * Math.exp(event.deltaY * 0.0012));
    },
    { signal, passive: false },
  );
  return {
    playing,
    refresh,
    clear,
    attack,
    heading(move, attacking, attackYaw) {
      const moving = Math.hypot(move.x, move.z) > 0.01;
      const target =
        attacking || aiming ? (attackYaw ?? yaw) : moving ? Math.atan2(move.x, move.z) : facing;
      const offset = target - facing;
      const turn = Math.atan2(Math.sin(offset), Math.cos(offset));
      const limit = turnRate / tickRate;
      facing += Math.max(-limit, Math.min(turn, limit));
      return facing;
    },
    look: () => look({ yaw, pitch, side: shoulder, aiming, zoom }),
    direction(right, forward) {
      const scale = (aiming ? adsSpeed : 1) / Math.max(1, Math.hypot(right, forward));
      return thirdPersonDirection(right * scale, forward * scale, yaw);
    },
    takeAttack() {
      const shot = pressed;
      pressed = undefined;
      return shot;
    },
  };
};
