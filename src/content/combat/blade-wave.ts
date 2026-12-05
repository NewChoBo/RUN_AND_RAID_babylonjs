import type { BladeWaveStyle } from './hero-fx/types.ts';

// Original blades stream: lines run straight back from the whole length of the blade, plain to
// see. They stay as thin as any speed line; there are more of them, longer and at full strength.
const lines = { count: 12, lifeTicks: 4, length: [1.5, 4.5], width: 0.03, opacity: 1 } as const;

/**
 * A broad crescent lying level, as wide as its hit: it sweeps everything in its path. Short
 * strokes comb back through it from just behind its edge.
 */
export const levelBladeWave: BladeWaveStyle = {
  form: 'level',
  color: '#ffffff',
  bodyColor: '#8fd4ff',
  halfSpan: 1.6,
  depth: 1.5,
  thickness: 0.07,
  height: 1.14,
  opacity: 0.95,
  glow: { color: '#9fd8ff', opacity: 0.55, reach: 0.35 },
  linesFrom: 0.2,
  lines: { count: 14, lifeTicks: 3, length: [0.5, 1.3], width: 0.024, opacity: 1 },
};

/** A tall narrow blade standing upright on the road: it cuts one line ahead. */
export const uprightBladeWave: BladeWaveStyle = {
  form: 'upright',
  color: '#ffffff',
  bodyColor: '#cfeaff',
  halfSpan: 1.7,
  depth: 1,
  thickness: 0.34,
  height: 1.75,
  opacity: 0.95,
  glow: { color: '#d6edff', opacity: 0.38, reach: 0.3 },
  lines: { ...lines, count: 8 },
};

/** Two blades that cross as they fly. */
export const crossedBladeWave: BladeWaveStyle = {
  form: 'cross',
  color: '#ffffff',
  bodyColor: '#9fe9ff',
  halfSpan: 1.4,
  depth: 0.9,
  thickness: 0.12,
  height: 1.15,
  opacity: 0.95,
  glow: { color: '#a8ecff', opacity: 0.4, reach: 0.3 },
  lines,
};

/**
 * A fang that tears along the ground: a tall blade on a broad base with a smaller one in its
 * wake, and lines scored into the road behind it. Several thrown side by side read as one cut
 * through the ground.
 */
export const fangBladeWave: BladeWaveStyle = {
  form: 'fang',
  color: '#ffffff',
  bodyColor: '#bfe6ff',
  halfSpan: 1.7,
  depth: 1.5,
  // Broad across as well as along: the camera looks at a fang from behind.
  thickness: 0.85,
  height: 1.7,
  opacity: 0.95,
  glow: { color: '#d6edff', opacity: 0.38, reach: 0.3 },
  lines: { count: 6, lifeTicks: 4, length: [1.8, 5], width: 0.03, opacity: 1 },
};
