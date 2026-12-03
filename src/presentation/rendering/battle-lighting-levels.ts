type RGB = readonly [number, number, number];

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
