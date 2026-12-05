import type { BladeWaveStyle } from './hero-fx/types.ts';

/** A broad blade lying level, as wide as its hit: it sweeps everything in its path. */
export const levelBladeWave: BladeWaveStyle = {
  form: 'level',
  color: '#ffffff',
  echoColor: '#8ad6ff',
  halfSpan: 1.6,
  bow: 2,
  thickness: 0.5,
  layers: 3,
  height: 1.14,
  opacity: 0.95,
};

/** A tall narrow blade standing upright: it cuts one line ahead. */
export const uprightBladeWave: BladeWaveStyle = {
  form: 'upright',
  color: '#ffffff',
  echoColor: '#bfe6ff',
  halfSpan: 1.7,
  bow: 1.7,
  thickness: 0.38,
  layers: 2,
  height: 1.7,
  opacity: 0.95,
};

/** Two blades that cross as they fly. */
export const crossedBladeWave: BladeWaveStyle = {
  form: 'cross',
  color: '#ffffff',
  echoColor: '#9fe9ff',
  halfSpan: 1.4,
  bow: 1.9,
  thickness: 0.36,
  layers: 2,
  height: 1.1,
  opacity: 0.95,
};
