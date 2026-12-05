import type { BladeWaveStyle } from './hero-fx/types.ts';

const lines = { count: 6, lifeTicks: 3, length: [0.8, 2.6], width: 0.022, opacity: 0.75 } as const;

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
  lines: { ...lines, count: 5 },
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
  lines,
};
