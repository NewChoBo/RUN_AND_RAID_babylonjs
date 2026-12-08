import { crosshairSkillOrder } from '#presentation/third-person/quick-cast.ts';
import { t } from '#content/locales/locale.ts';
import {
  behindHero,
  clampPitch,
  initialPitch,
  thirdPersonDirection,
} from '#presentation/third-person/camera.ts';
import type { FieldCombatMode, FieldScenario } from '../combat/field-combat-mode.ts';
import { devicePreferences } from '../../platform/browser/device/preferences.ts';
import { openFieldPicker, fieldMapChoice } from '../combat/field-picker.ts';
import { element, uiButton } from '../../ui/elements.ts';

export function openThirdPersonCombat(
  signal: AbortSignal,
  exit: () => void,
  scenarios: readonly [FieldScenario, ...FieldScenario[]],
) {
  openFieldPicker(signal, exit, t('ui', 'thirdPersonCombat'), (menu) => {
    let selected = scenarios[0];
    const group = element('div', menu);
    group.className = 'survival-mode-choice';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', t('survivors', 'mode'));
    for (const scenario of scenarios) {
      const button = uiButton(scenario.title(), {
        variant: 'compact',
        action() {
          selected = scenario;
          for (const peer of group.children)
            peer.setAttribute('aria-pressed', String(peer === button));
        },
      });
      button.setAttribute('aria-pressed', String(scenario === selected));
      group.append(button);
    }
    element('p', menu, t('thirdPerson', 'instructions')).className = 'survival-mode-info';
    const map = fieldMapChoice(menu);
    return (entry) => selected.play(entry, map.selected(), thirdPersonCombat);
  });
}

const thirdPersonCombat: FieldCombatMode = {
  attacks: 'direct',
  quickCast: crosshairSkillOrder,
  title: () => t('ui', 'thirdPersonCombat'),
  keyboardHint: () => t('thirdPerson', 'keyboard'),
  controls(surface, signal, enabled, aimShot) {
    let yaw = 0;
    let pitch = initialPitch;
    let pressed: ReturnType<typeof aimShot>;
    let turning: { id: number; x: number; y: number } | undefined;
    let requesting = false;
    let lockWanted = false;
    let lockedBefore = false;
    const listeners = { signal };
    const locked = () => document.pointerLockElement === surface;
    const attack = () => {
      if (enabled()) pressed = aimShot();
    };
    const turn = (dx: number, dy: number) => {
      const scale = 0.0032 * devicePreferences.get().sensitivity;
      yaw += dx * scale;
      pitch = clampPitch(pitch - dy * scale);
    };
    const release = () => {
      if (turning && surface.hasPointerCapture(turning.id))
        surface.releasePointerCapture(turning.id);
      turning = undefined;
    };
    function clear() {
      release();
      pressed = undefined;
      lockWanted = false;
      if (locked()) document.exitPointerLock();
    }
    document.addEventListener(
      'pointerlockchange',
      () => {
        requesting = false;
        release();
        if (lockedBefore && !locked()) lockWanted = false;
        lockedBefore = locked();
        if (locked() && (!lockWanted || !enabled())) document.exitPointerLock();
      },
      listeners,
    );
    document.addEventListener(
      'pointerlockerror',
      () => {
        requesting = false;
      },
      listeners,
    );
    document.addEventListener(
      'mousemove',
      (event) => {
        const overField = event.target instanceof Node && surface.contains(event.target);
        if (enabled() && (locked() || (lockWanted && !requesting && !turning && overField)))
          turn(event.movementX, event.movementY);
      },
      listeners,
    );
    surface.addEventListener(
      'mousedown',
      (event) => {
        if (event.button !== 0 || !enabled()) return;
        lockWanted = true;
        if (!locked() && !requesting && surface.requestPointerLock) {
          requesting = true;
          // Embedded browsers may deny capture. Mouse movement over the field still aims.
          try {
            surface.requestPointerLock()?.catch(() => {
              requesting = false;
            });
          } catch {
            requesting = false;
          }
        }
        attack();
      },
      listeners,
    );
    surface.addEventListener(
      'pointerdown',
      (event) => {
        if (!enabled() || locked() || turning) return;
        if (event.pointerType === 'mouse') {
          if (event.button !== 2) return;
        } else {
          const bounds = surface.getBoundingClientRect();
          if (event.clientX < bounds.left + bounds.width / 2) return;
          event.preventDefault();
        }
        surface.setPointerCapture(event.pointerId);
        turning = { id: event.pointerId, x: event.clientX, y: event.clientY };
      },
      listeners,
    );
    surface.addEventListener(
      'pointermove',
      (event) => {
        if (turning?.id !== event.pointerId || !enabled() || locked()) return;
        turn(event.clientX - turning.x, event.clientY - turning.y);
        turning.x = event.clientX;
        turning.y = event.clientY;
      },
      listeners,
    );
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      surface.addEventListener(
        event,
        (e) => {
          if (turning?.id === e.pointerId) release();
        },
        listeners,
      );
    surface.addEventListener('contextmenu', (event) => event.preventDefault(), listeners);
    signal.addEventListener('abort', clear, { once: true });
    return {
      heading: () => yaw,
      look: () => behindHero(yaw, pitch),
      direction: (right, forward) => thirdPersonDirection(right, forward, yaw),
      attack,
      takeAttack() {
        const shot = pressed;
        pressed = undefined;
        return shot;
      },
      clear,
    };
  },
};
