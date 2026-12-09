import type { FieldSkill } from '#game/session/field-session.ts';
import type { AimPad } from './aim/aim-pad.ts';

const skillKeys = new Map<string, FieldSkill>([
  ['KeyQ', 'q'],
  ['ShiftLeft', 'w'],
  ['ShiftRight', 'w'],
  ['KeyE', 'e'],
  ['KeyR', 'r'],
]);
/** Number keys spend a run's skill points on Q, W, E and R. */
const upgradeKeys = new Map<string, FieldSkill>([
  ['Digit1', 'q'],
  ['Digit2', 'w'],
  ['Digit3', 'e'],
  ['Digit4', 'r'],
]);
const arrowDelta = new Map<string, readonly [number, number]>([
  ['ArrowLeft', [-1, 0]],
  ['ArrowRight', [1, 0]],
  ['ArrowUp', [0, -1]],
  ['ArrowDown', [0, 1]],
]);

interface FieldKeyActions {
  /** Whether the field takes keys now. */
  enabled(): boolean;
  /** Track held keys during pointer capture without sending gameplay commands. */
  trackMovement?(): boolean;
  readonly aim?: Pick<AimPad, 'skill' | 'adjust' | 'confirm' | 'close'>;
  settingsEnabled?(): boolean;
  settings(): void;
  standings?(): void;
  attack?(): void;
  /** A key went down. Falsy when it does not move the hero. */
  pressMove(code: string): unknown;
  releaseMove(code: string): void;
  jump(): void;
  releaseJump(): void;
  skill(skill: FieldSkill): void;
  /** Spend a skill point on `skill`. Absent outside a run. */
  upgrade?(skill: FieldSkill): void;
}

/**
 * The keyboard of a playable field. The arrow keys move the hero, or steer the aim while a
 * skill is being aimed.
 */
export function bindFieldKeys(signal: AbortSignal, actions: FieldKeyActions) {
  const aimKeys = new Set<string>();
  window.addEventListener(
    'keydown',
    (event) => {
      // A dialog over the field, such as the augment picker, has already taken the key.
      if (event.defaultPrevented) return;
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      if (!actions.enabled() && !(event.code === 'Escape' && actions.settingsEnabled?.())) {
        if (actions.trackMovement?.() && actions.pressMove(event.code)) event.preventDefault();
        return;
      }
      if (
        actions.standings &&
        event.code === 'Tab' &&
        !event.shiftKey &&
        (document.pointerLockElement || event.target instanceof HTMLCanvasElement)
      ) {
        event.preventDefault();
        if (!event.repeat) actions.standings();
        return;
      }
      if (actions.aim && actions.aim.skill !== null) {
        const delta = arrowDelta.get(event.code);
        if (delta || event.code === 'Enter' || event.code === 'Escape') {
          event.preventDefault();
          if (delta) {
            aimKeys.add(event.code);
            let x = 0;
            let y = 0;
            for (const key of aimKeys) {
              const [dx, dy] = arrowDelta.get(key)!;
              x += dx;
              y += dy;
            }
            actions.aim.adjust(x, y);
          } else if (!event.repeat && event.code === 'Enter') actions.aim.confirm();
          else if (event.code === 'Escape') actions.aim.close();
          return;
        }
      }
      if (event.code === 'Escape' && !event.repeat) {
        event.preventDefault();
        actions.settings();
        return;
      }
      if (event.code === 'KeyF' && actions.attack && actions.aim?.skill == null) {
        event.preventDefault();
        if (!event.repeat) actions.attack();
        return;
      }
      if (actions.pressMove(event.code)) {
        event.preventDefault();
        return;
      }
      const skill = skillKeys.get(event.code);
      if (event.code === 'Space') {
        event.preventDefault();
        if (!event.repeat) actions.jump();
      }
      if (skill && !event.repeat) {
        event.preventDefault();
        actions.skill(skill);
      }
      const upgrade = upgradeKeys.get(event.code);
      if (upgrade && actions.upgrade && !event.repeat) {
        event.preventDefault();
        actions.upgrade(upgrade);
      }
    },
    { signal },
  );
  window.addEventListener(
    'keyup',
    (event) => {
      actions.releaseMove(event.code);
      aimKeys.delete(event.code);
      if (event.code === 'Space') actions.releaseJump();
    },
    { signal },
  );
  return {
    /** Aiming began or ended. The arrow keys change hands, so the held ones are let go. */
    aimToggled(open: boolean) {
      aimKeys.clear();
      if (open) for (const key of arrowDelta.keys()) actions.releaseMove(key);
    },
  };
}
