import type { RaidHealthChange } from '../../../game/raid/raid-view.ts';
import { RAID_IMPACT_FEEDBACK } from '../../../content/raid/battle/impact-feedback.ts';

const { durationTicks, maxLiftMetres } = RAID_IMPACT_FEEDBACK.camera;

/** A short camera translation for local heavy contacts. Simultaneous area hits share one pulse. */
export function raidImpactCameraLift(
  changes: readonly RaidHealthChange[],
  frameTick: number,
  slot: number,
) {
  let newest = -Infinity;
  for (const hit of changes) {
    if (
      hit.impact === 'heavy' &&
      hit.amount < 0 &&
      hit.tick <= frameTick &&
      (hit.from === slot || hit.target === slot)
    )
      newest = Math.max(newest, hit.tick);
  }
  const age = frameTick - newest;
  if (age >= durationTicks) return 0;
  const phase = age / durationTicks;
  return maxLiftMetres * (1 - phase) ** 2 * Math.cos(Math.PI * phase);
}
