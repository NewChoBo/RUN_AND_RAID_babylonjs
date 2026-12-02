import { createPawnJetJump } from '../../pawn/movement/jet-jump.ts';
import { raidAirMovementAt } from './air-movement.ts';
import { RAID_HZ } from '../raid-rules.ts';
import type { RaidRunner } from '../raid-view.ts';

export const JET_CAPACITY = 60;
const jetByRate = new Map<number, ReturnType<typeof createPawnJetJump>>();
export function raidJetAt(tickRate: number) {
  const cached = jetByRate.get(tickRate);
  if (cached) return cached;
  const scale = RAID_HZ / tickRate;
  const jet = createPawnJetJump(raidAirMovementAt(tickRate), {
    capacity: JET_CAPACITY,
    ceiling: 5,
    liftPerTick: 0.12 * scale,
    rechargePerTick: 0.5 * scale,
    fuelPerTick: scale,
  });
  jetByRate.set(tickRate, jet);
  return jet;
}

export const isJetFiring = (runner: RaidRunner) => raidJetAt(runner.tickRate).isFiring(runner);
