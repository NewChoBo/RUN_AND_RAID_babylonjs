import type { GraphicsFeatures, GraphicsLevel, GraphicsStrength } from '../contract/options.ts';

/** Everything a graphics preset sets: the look features and the host's resolution scale. */
export interface GraphicsDetail extends GraphicsFeatures {
  /** Drawing-buffer scale against the device's own density, from 0.5 to 1. */
  readonly resolutionScale: number;
}

export interface GraphicsPreset {
  readonly quality: GraphicsLevel;
  readonly strength: GraphicsStrength;
}

const resolutionScales = { low: 0.6, medium: 0.8, high: 1 } as const satisfies Record<
  GraphicsLevel,
  number
>;

/**
 * The features a quality and effect-strength preset turn on. Every engine reads the same values,
 * so no driver guesses what a quality level means.
 */
export function graphicsPreset({ quality, strength }: GraphicsPreset): GraphicsDetail {
  const enhanced = strength !== 'off';
  const high = quality === 'high';
  const low = quality === 'low';
  return {
    shadows: high ? (strength === 'strong' ? 'wide' : 'near') : 'off',
    postProcessing: high && enhanced,
    antialiasing: !low,
    grading: strength,
    rimLight: !low && enhanced,
    surfaceRelief: low ? 'off' : strength,
    characterFinish: low ? 'off' : strength,
    metals: high ? 'reflective' : low ? 'plain' : 'polished',
    resolutionScale: resolutionScales[quality],
  };
}
