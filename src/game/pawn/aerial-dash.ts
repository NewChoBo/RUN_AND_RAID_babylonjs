import { clamp } from '../../shared/math.ts';

/** Horizontal travel starts after takeoff and finishes before the recovery pose. */
export const aerialTravelFraction = (ticks: number) => clamp((ticks - 3) / 33, 0, 1);
