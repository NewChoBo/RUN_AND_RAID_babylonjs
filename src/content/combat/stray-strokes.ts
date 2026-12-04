import { fxLifeTicks, type StrayStrokeStyle } from './hero-fx/types.ts';

/** Short rays out of the edge of a burst: a ground pulse or an area hit. */
export const burstStrays: StrayStrokeStyle = {
  count: 7,
  lifeTicks: fxLifeTicks.brief - 2,
  lengthInRadii: [0.2, 0.55],
  startInRadii: 0.88,
  driftInRadii: 0.3,
  lean: 0.18,
  twist: 0.7,
  breakChance: 0.35,
  rise: 0.4,
  width: 0.06,
  height: 0.1,
  opacity: 0.9,
};

/** Strokes flung off a spinning weapon, along its turn. A spin throws a new set every life. */
export const whirlStrays: StrayStrokeStyle = {
  count: 6,
  lifeTicks: fxLifeTicks.brief - 3,
  lengthInRadii: [0.25, 0.7],
  startInRadii: 0.72,
  driftInRadii: 0.22,
  lean: 0.85,
  twist: 0.9,
  breakChance: 0.4,
  rise: 0.12,
  width: 0.055,
  height: 1,
  opacity: 0.85,
};
