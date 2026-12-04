import { graphicsStrengths, type GraphicsStrength } from '#engine-interface/contract/options.ts';
import type { LightingSpec, LightLevels } from '#engine-interface/contract/stage.ts';

type RGB = readonly [number, number, number];

/** How far each graphics strength moves from the base profile to the enhanced one. */
export const graphicsStrengthScale = {
  off: 0,
  weak: 0.3,
  medium: 0.65,
  strong: 1,
} as const satisfies Record<GraphicsStrength, number>;

/** Shared look of a battle scene: the base profile and the "enhanced" end of the strength slider. */
export interface BattleLightingProfile {
  contrast: number;
  saturation: number;
  fill: { direction?: RGB; color: RGB; ground: RGB; intensity: number };
  sun: { direction: RGB; color: RGB; intensity: number };
  enhanced: {
    exposure: number;
    contrast: number;
    saturation: number;
    fillIntensity: number;
    sunIntensity: number;
    rim: { direction: RGB; color: RGB; intensity: number };
    vignette: { stretch: number; weight: number; color: readonly [number, number, number, number] };
    bloom: { threshold: number; weight: number; kernel: number; scale: number };
  };
}

/**
 * Light and grading values for a graphics strength from 0 (off) to 1 (strong).
 * Every renderer applies the same numbers with its own lights and post-processing.
 */
export function battleLightingLevels(profile: BattleLightingProfile, amount: number) {
  const blend = (base: number, enhanced: number) => base + (enhanced - base) * amount;
  const { enhanced } = profile;
  return {
    /** Global saturation on Babylon's ColorCurves scale, -100 to 100. */
    saturation: blend(profile.saturation, enhanced.saturation),
    contrast: blend(profile.contrast, enhanced.contrast),
    exposure: blend(1, enhanced.exposure),
    fillIntensity: blend(profile.fill.intensity, enhanced.fillIntensity),
    sunIntensity: blend(profile.sun.intensity, enhanced.sunIntensity),
    rimIntensity: enhanced.rim.intensity * amount,
    vignetteWeight: enhanced.vignette.weight * amount,
    bloomWeight: enhanced.bloom.weight * amount,
  };
}

/** The lights of a battle scene with the levels of every graphics strength, for a stage. */
export function battleLightingSpec(profile: BattleLightingProfile): LightingSpec {
  const { fill, sun, enhanced } = profile;
  const levels = {} as Record<GraphicsStrength, LightLevels>;
  for (const strength of graphicsStrengths)
    levels[strength] = {
      ...battleLightingLevels(profile, graphicsStrengthScale[strength]),
      toneMapping: strength === 'medium' || strength === 'strong',
    };
  return {
    fill: { direction: fill.direction ?? [0, 1, 0], color: fill.color, ground: fill.ground },
    sun: { direction: sun.direction, color: sun.color },
    rim: { direction: enhanced.rim.direction, color: enhanced.rim.color },
    vignette: { stretch: enhanced.vignette.stretch, color: enhanced.vignette.color },
    bloom: {
      threshold: enhanced.bloom.threshold,
      kernel: enhanced.bloom.kernel,
      scale: enhanced.bloom.scale,
    },
    levels,
  };
}
