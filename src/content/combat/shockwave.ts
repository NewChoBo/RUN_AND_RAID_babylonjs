import type { ShockwaveStyle } from './hero-fx/types.ts';

/** The shapes of shockwave. */
export type ShockwaveKind = 'rim' | 'slam' | 'sweep';

/**
 * The shockwaves a skill picks from, by shape (docs/architecture/FX.md, 충격파). A skill takes one
 * whole and changes its colour, size and timing. Rings without a colour take the colour of what
 * the wave belongs to.
 */
export const shockwaves = {
  /**
   * One thin ring that runs out to the edge of the hit, with a thinner one behind it: the wave of
   * an area hit whose skill has no effect of its own.
   */
  rim: {
    startScale: 0.3,
    expandTicks: 5,
    lifeTicks: 9,
    rings: [
      // Thin, and as wide whatever the radius: it shows how far the hit reaches and is not the
      // effect itself.
      { radiusScale: 1, width: 0.035, height: 0.08, opacity: 0.8 },
      { radiusScale: 0.78, width: 0.02, height: 0.08, opacity: 0.4 },
    ],
  },
  /**
   * A heavy landing: an outer ring and an inner one that run out for the whole life of the wave,
   * at full strength for its first third. It lasts 0.58 s.
   */
  slam: {
    startScale: 0.33,
    expandTicks: 17.4,
    lifeTicks: 17.4,
    rings: [
      { radiusScale: 1, height: 0.1, opacity: 0.94 },
      { radiusScale: 0.68, height: 0.1, opacity: 0.51 },
    ],
  },
  /**
   * One ring that runs from near the edge of a field to the edge, fading all the way: the wave
   * of each damage pulse of a field.
   */
  sweep: {
    startScale: 0.8,
    expandTicks: 10.5,
    lifeTicks: 10.5,
    holdTicks: 0,
    rings: [{ radiusScale: 1, thickness: 0.04, height: 0.1, opacity: 0.85 }],
  },
} as const satisfies Readonly<Record<ShockwaveKind, ShockwaveStyle>>;
