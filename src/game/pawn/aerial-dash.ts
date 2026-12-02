import { clamp } from '../../shared/math.ts';

export const AERIAL_LANDING_TICK = 36;
const takeoffTicks = 3;

/** Road travel includes a short takeoff pose. */
export function aerialTravelFraction(ticks: number) {
  return clamp((ticks - takeoffTicks) / (AERIAL_LANDING_TICK - takeoffTicks), 0, 1);
}
