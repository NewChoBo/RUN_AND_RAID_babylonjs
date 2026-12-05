import type { ShockwaveStyle } from './hero-fx/types.ts';

/**
 * The shockwave of an area hit whose skill has no effect of its own: one ring that runs out to
 * the edge of the hit, with a thinner one behind it.
 */
export const defaultShockwave: ShockwaveStyle = {
  startScale: 0.3,
  expandTicks: 5,
  lifeTicks: 9,
  rings: [
    // Thin, and as wide whatever the radius: it shows how far the hit reaches and is not the
    // effect itself.
    { radiusScale: 1, width: 0.035, height: 0.08, opacity: 0.8 },
    { radiusScale: 0.78, width: 0.02, height: 0.08, opacity: 0.4 },
  ],
};
