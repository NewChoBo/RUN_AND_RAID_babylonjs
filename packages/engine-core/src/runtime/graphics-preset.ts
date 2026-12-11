import type { GraphicsFeatures, GraphicsLevel, GraphicsStrength } from '../contract/options.ts';

export interface GraphicsPreset {
  readonly quality: GraphicsLevel;
  readonly strength: GraphicsStrength;
}

/**
 * The features a quality and effect-strength preset turn on. Every engine reads the same values,
 * so no driver guesses what a quality level means. The render resolution is chosen apart from
 * the preset.
 */
export function graphicsPreset({ quality, strength }: GraphicsPreset): GraphicsFeatures {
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
  };
}
