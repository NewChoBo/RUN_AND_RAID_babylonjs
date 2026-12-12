import type { HitBurstStyle } from './hero-fx/types.ts';

/** The shapes of body burst. */
export type BodyBurstKind = 'radiant';

/**
 * Bursts out of a body that are not a hit landing on it, by shape: what a spin or a release throws
 * out of its caster. They are made of the same parts as a hit burst (a core, a mark and pieces)
 * but have no kind of hit (`HitKind`) and lean no way, so a skill names one here instead of
 * pretending to be a hit. A skill takes one whole and changes its colour, size and timing.
 */
export const bodyBursts = {
  /** A white flare out of the middle of the body, with thin streaks leaving it every way. */
  radiant: {
    color: '#ffffff',
    core: {
      color: '#ffffff',
      pattern: 'glint',
      opacity: 0.9,
      width: [0.9, 2.4],
      stretch: 1,
      ticks: 4,
    },
    // All round: the streaks leave the body every way.
    spray: {
      form: 'streak',
      count: 10,
      lifeTicks: 7,
      spread: Math.PI,
      strays: 0,
      length: [0.8, 2.4],
      width: 0.035,
      start: 0.3,
      reach: 1.2,
      fall: 0,
      bend: 0.25,
      breakChance: 0.36,
      opacity: 0.9,
    },
  },
} as const satisfies Readonly<Record<BodyBurstKind, HitBurstStyle>>;
