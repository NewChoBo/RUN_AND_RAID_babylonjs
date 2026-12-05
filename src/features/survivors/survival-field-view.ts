import {
  quarterViewYaw,
  survivalViewDirection,
  thirdPersonPitch,
  type SurvivalLook,
} from '#presentation/survivors/survival-camera.ts';
import { devicePreferences } from '../../platform/browser/device/preferences.ts';

/** Radians the look turns per pixel the pointer moves, at an aim sensitivity of 1. */
const turnPerPixel = 0.0032;
/** The look's pitch when the field opens: a little down, over the hero. */
const restingPitch = -0.2;
const shoulders = { left: -1, center: 0, right: 1 } as const;

/**
 * How the player sees the survival field: the quarter view, or a third-person camera they turn
 * with the mouse (locked to the field after a click, when the settings allow it) or by dragging
 * on the right half of a touch screen. Movement and directional aims follow the camera.
 */
export function createSurvivalFieldView(
  surface: HTMLElement,
  signal: AbortSignal,
  enabled: () => boolean,
) {
  let yaw = quarterViewYaw;
  let pitch = restingPitch;
  let drag: { id: number; x: number; y: number } | undefined;
  const preferences = () => devicePreferences.get();
  const third = () => preferences().survivalView === 'third';
  const locked = () => surface.ownerDocument.pointerLockElement === surface;

  function turn(dx: number, dy: number) {
    const rate = turnPerPixel * preferences().sensitivity;
    yaw += dx * rate;
    pitch = Math.max(thirdPersonPitch.min, Math.min(thirdPersonPitch.max, pitch - dy * rate));
  }

  surface.addEventListener(
    'pointerdown',
    (event) => {
      if (!third() || !enabled()) return;
      if (event.pointerType === 'mouse') {
        if (preferences().pointerLock && !locked())
          void Promise.resolve(surface.requestPointerLock()).catch(() => {});
        else if (!preferences().pointerLock && event.button === 2)
          drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
        return;
      }
      // A touch on the right half turns the camera; the left half is the movement stick's.
      const bounds = surface.getBoundingClientRect();
      if (event.clientX < bounds.left + bounds.width / 2 || drag) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    },
    { signal },
  );
  surface.ownerDocument.addEventListener(
    'pointermove',
    (event) => {
      if (!third() || !enabled()) return;
      if (locked()) {
        turn(event.movementX, event.movementY);
        return;
      }
      if (!drag || event.pointerId !== drag.id) return;
      turn(event.clientX - drag.x, event.clientY - drag.y);
      drag.x = event.clientX;
      drag.y = event.clientY;
    },
    { signal },
  );
  const endDrag = (event: PointerEvent) => {
    if (drag?.id === event.pointerId) drag = undefined;
  };
  surface.ownerDocument.addEventListener('pointerup', endDrag, { signal });
  surface.ownerDocument.addEventListener('pointercancel', endDrag, { signal });
  surface.addEventListener(
    'contextmenu',
    (event) => {
      if (third()) event.preventDefault();
    },
    { signal },
  );

  return {
    /** Whether the field is seen over the hero's shoulder now. */
    get third() {
      return third();
    },
    /** Whether the mouse is held by the field, so its pointer is the crosshair. */
    get locked() {
      return locked();
    },
    /** Where the third-person camera looks. Undefined in the quarter view. */
    look(): SurvivalLook | undefined {
      return third()
        ? { yaw, pitch, shoulder: shoulders[preferences().cameraShoulder] }
        : undefined;
    },
    /** A direction given on the screen as a direction on the ground, for the current camera. */
    direction: (right: number, up: number) =>
      survivalViewDirection(right, up, third() ? yaw : undefined),
    /** Let the mouse go, as when a menu opens. */
    release() {
      drag = undefined;
      if (locked()) surface.ownerDocument.exitPointerLock();
    },
  };
}

export type SurvivalFieldView = ReturnType<typeof createSurvivalFieldView>;
