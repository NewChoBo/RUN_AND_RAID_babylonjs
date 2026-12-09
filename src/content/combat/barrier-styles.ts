import type { BarrierLightStyle } from './hero-fx/types.ts';

/** A shell of lightning: clear, veined, and crawling with arcs. */
export const electricBarrier: BarrierLightStyle = {
  color: '#9fd4ff',
  opacity: 0.1,
  rimOpacity: 0.85,
  glintColor: '#eaf6ff',
  glintWidth: 0.14,
  glints: [],
  surface: 'crackle',
  surfaceOpacity: 0.7,
  surfaceTurnsPerSecond: 0.35,
  arcs: {
    color: '#eaf6ff',
    count: 4,
    everyTicks: 3,
    segments: 5,
    step: 0.34,
    width: 0.022,
    opacity: 1,
  },
};

/**
 * A magnetic field held in plates: hard seams, and now and then a spark along one. The field is a
 * ball around all of its bearer, weapon and shield included.
 */
export const magneticBarrier: BarrierLightStyle = {
  shell: 'sphere',
  color: '#ffd27a',
  opacity: 0.12,
  rimOpacity: 0.8,
  glintColor: '#fff0c8',
  glintWidth: 0.16,
  glints: [],
  surface: 'facets',
  surfaceOpacity: 0.6,
  surfaceTurnsPerSecond: 0.08,
  arcs: {
    color: '#fff3d0',
    count: 2,
    everyTicks: 6,
    segments: 3,
    step: 0.3,
    width: 0.02,
    opacity: 0.8,
  },
};
