import type { HitBurstStyle } from './hero-fx/types.ts';

/** The burst of any skill's hit that does not style its own. */
export const defaultHitBurst: HitBurstStyle = {
  flash: { width: [0.7, 1.7], ticks: 4 },
  rays: { count: 7, lifeTicks: 6, length: [0.35, 1.1], start: 0.25, drift: 0.7, width: 0.03 },
  opacity: 0.95,
};

/** How much bigger or smaller a burst is for the weight of its hit. */
export const hitBurstWeights = { light: 0.8, heavy: 1.3, repeated: 0.5 } as const;
