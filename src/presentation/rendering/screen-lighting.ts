import type { LightingSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import { battleLightingSpec } from './battle-lighting-levels.ts';

type RGB = readonly [number, number, number];

/**
 * Plain light for a screen outside a match, such as an editor or a preview: a sky fill and an
 * optional sun, the same at every graphics strength, without grading, rim, vignette or bloom.
 */
export function screenLighting({
  fill,
  sun = { direction: [0, -1, 0], color: [1, 1, 1], intensity: 0 },
}: {
  fill: { direction: RGB; color?: RGB; ground?: RGB; intensity: number };
  sun?: { direction: RGB; color?: RGB; intensity: number };
}): LightingSpec {
  const white: RGB = [1, 1, 1];
  const black: RGB = [0, 0, 0];
  const lighting = battleLightingSpec({
    contrast: 1,
    saturation: 0,
    fill: {
      direction: fill.direction,
      color: fill.color ?? white,
      ground: fill.ground ?? black,
      intensity: fill.intensity,
    },
    sun: { direction: sun.direction, color: sun.color ?? white, intensity: sun.intensity },
    enhanced: {
      exposure: 1,
      contrast: 1,
      saturation: 0,
      fillIntensity: fill.intensity,
      sunIntensity: sun.intensity,
      rim: { direction: [0, -1, 0], color: white, intensity: 0 },
      vignette: { stretch: 0, weight: 0, color: [0, 0, 0, 0] },
      bloom: { threshold: 1, weight: 0, kernel: 16, scale: 0.5 },
    },
  });
  const levels = Object.fromEntries(
    Object.entries(lighting.levels).map(([strength, level]) => [
      strength,
      { ...level, toneMapping: false },
    ]),
  ) as unknown as LightingSpec['levels'];
  return { ...lighting, levels };
}
