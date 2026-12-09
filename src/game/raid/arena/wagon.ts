import { RAID_HZ, RAID_LOCOMOTION, WAGON } from '../raid-rules.ts';
import type { CombatPoint } from '../../combat/combat-state.ts';
import { smoothstep } from '../../../shared/math.ts';
import { wagonHull } from '../../structures/wagon.ts';

// The raid's wagon: the path it drives ahead of the runners, in horizontal road metres.
const centerZ = WAGON.z + 1;
// Restoration timing: alternate short straight runs with a drift of one tenth of the road width.
const laneOffsets = [0, 0, 1.8, 1.8, -1.8, -1.8, 0] as const;
const legTicks = 3 * RAID_HZ;
const legPhase = (tick: number) => (Math.max(0, tick) / legTicks) % (laneOffsets.length - 1);

/** The match clock drives simulation, replay and fractional render frames along the same path. */
export function wagonCenter(tick: number): CombatPoint {
  const phase = legPhase(tick);
  const leg = Math.floor(phase);
  const t = phase - leg;
  const blend = smoothstep(t);
  return { x: laneOffsets[leg]! + (laneOffsets[leg + 1]! - laneOffsets[leg]!) * blend, z: centerZ };
}

/** Heading in the road frame. The wagon advances even though its chase-frame Z stays fixed. */
export function wagonHeading(tick: number) {
  const phase = legPhase(tick);
  const leg = Math.floor(phase);
  const t = phase - leg;
  const lateralSpeed =
    (laneOffsets[leg + 1]! - laneOffsets[leg]!) * 6 * t * (1 - t) * (RAID_HZ / legTicks);
  return Math.atan2(lateralSpeed, RAID_LOCOMOTION.roadMetresPerSecond);
}

/** The wagon the runners chase, as attacks reach it along that path. */
export const {
  contact: wagonContact,
  sectorContact: wagonSectorContact,
  segmentContact: wagonSegmentContact,
  projectileContact: wagonProjectileContact,
  target: wagonTarget,
} = wagonHull(wagonCenter);
