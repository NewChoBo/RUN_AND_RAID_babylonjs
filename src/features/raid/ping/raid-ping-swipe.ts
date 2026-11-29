import { RAID_TOUCH } from '../../../content/raid/battle/controls.ts';
import type { RaidPing } from '../../../game/raid/raid-view.ts';

export function createPingSwipe(
  centerX: number,
  centerY: number,
  press: Pick<PointerEvent, 'clientX' | 'clientY'>,
  onTrigger: boolean,
) {
  let tap = onTrigger;
  return {
    get isTap() {
      return tap;
    },
    direction(point: Pick<PointerEvent, 'clientX' | 'clientY'>): RaidPing | null {
      // A swipe follows the finger's travel even when the press began at the rim.
      // A direct press on an open choice instead uses its position on the wheel.
      const dx = point.clientX - (onTrigger ? press.clientX : centerX);
      const dy = point.clientY - (onTrigger ? press.clientY : centerY);
      if (Math.hypot(dx, dy) < RAID_TOUCH.pingDeadZonePx) return null;
      tap = false;
      if (
        onTrigger &&
        Math.hypot(point.clientX - centerX, point.clientY - centerY) < RAID_TOUCH.pingDeadZonePx
      )
        return null;
      if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'enemy1' : 'enemy2';
      return dy < 0 ? 'advance' : 'retreat';
    },
  };
}
