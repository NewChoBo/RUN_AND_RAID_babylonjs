import type { BladeWaveStyle } from './hero-fx/types.ts';

// Original blades stream: lines run straight back from the whole length of the blade, plain to
// see. They stay as thin as any speed line; there are more of them, longer and at full strength.
const lines = { count: 12, lifeTicks: 4, length: [1.5, 4.5], width: 0.03, opacity: 1 } as const;

/** A broad blade lying level, as wide as its hit: it sweeps everything in its path. */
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
  lines,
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
