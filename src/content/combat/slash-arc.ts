import type { SlashArcStyle } from './hero-fx/types.ts';

/** The shapes of slash arc. */
export type SlashArcKind = 'cut' | 'whirl' | 'hairline';

/**
 * The slash arcs a skill picks from, by shape (docs/architecture/FX.md, 베기 호). A skill takes
 * one whole and changes its colour, size and timing; the echoes take the hero's own colour unless
 * it names one.
 */
export const slashArcs = {
  /** One broad crescent in front of the cutter: the arc of any skill that cuts and picks none. */
  cut: {
    color: '#f6fbff',
    ticks: 8,
    reachInRadii: 0.85,
    sweep: 2.4,
    thickness: 0.5,
    tilt: 0.18,
    layers: 3,
    height: 1,
    opacity: 0.9,
  },
  /** A broad crescent swung almost the whole way round the cutter, with more behind it. */
  whirl: {
    color: '#ffffff',
    ticks: 10,
    reachInRadii: 1,
    sweep: 5.6,
    thickness: 0.8,
    tilt: 0.14,
    layers: 5,
    height: 1,
    opacity: 1,
  },
  /** A thin hot line in a soft halo, not a band: one of many cuts scribbled round a spin. */
  hairline: {
    color: '#ffffff',
    ticks: 10,
    reachInRadii: 1,
    sweep: 2.4,
    thickness: 0.3,
    core: 0.35,
    tilt: 0,
    layers: 2,
    height: 0,
    opacity: 0.85,
  },
} as const satisfies Readonly<Record<SlashArcKind, SlashArcStyle>>;

/** The reach of a cut whose hit records no radius, in metres. */
export const slashArcReach = 2.4;
