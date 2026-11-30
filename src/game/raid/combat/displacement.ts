import { RAID_IMPACT_FEEDBACK } from '#content/raid/battle/impact-feedback.ts';
import { smoothstep } from '../../../shared/math.ts';
import type { RaidPoint, RaidRunner, Runner } from '../raid-view.ts';

/** Offset a displayed point while the body catches up to the resolved hit. */
export function raidDisplacedPosition(point: RaidPoint, r: RaidRunner, subtick = 0): RaidPoint {
  const offset = r.displacement;
  if (!offset) return point;
  const remaining =
    Math.max(0, offset.remaining - subtick) / RAID_IMPACT_FEEDBACK.displacementTicks;
  const weight = smoothstep(remaining);
  return { x: point.x + offset.x * weight, z: point.z + offset.z * weight };
}

export function displaceRaidRunner(r: Runner, to: RaidPoint, fromSlot: number) {
  if (r.x === to.x && r.z === to.z) return;
  const from = raidDisplacedPosition(r, r);
  r.displacement = {
    from: fromSlot,
    x: from.x - to.x,
    z: from.z - to.z,
    remaining: RAID_IMPACT_FEEDBACK.displacementTicks,
  };
  r.x = to.x;
  r.z = to.z;
}

export function advanceRaidDisplacement(r: Runner) {
  const offset = r.displacement;
  if (offset)
    r.displacement =
      offset.remaining > 1 ? { ...offset, remaining: offset.remaining - 1 } : undefined;
}
