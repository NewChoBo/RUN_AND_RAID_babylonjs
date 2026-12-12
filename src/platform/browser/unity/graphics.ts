import type { Capabilities } from '@run-and-raid/engine-core/contract/driver.ts';
import { CLASSIC_SURFACES_FINISH } from '@run-and-raid/engine-core/contract/look.ts';

/**
 * The look features and graphics interfaces Unity offers: sun shadows near or wide, bloom and
 * vignette, multisampling, grading, the rim light, the relief of classic stone and the heroes'
 * material finish. The player picks no graphics interface. No engine import, for settings screens.
 */
export const unityGraphics = {
  features: [
    'shadows',
    'postProcessing',
    'antialiasing',
    'grading',
    'rimLight',
    'surfaceRelief',
    'characterFinish',
  ],
  apis: [],
} as const satisfies Pick<Capabilities, 'features' | 'apis'>;

/**
 * The `ModelSpec.finish` keys the Unity stage applies (engines/unity/Assets/Scripts/StageFinish.cs):
 * the hero finish (`HERO_MODEL_FINISH`), named here because this adapter reads no presentation, and
 * the classic look of scenery stone.
 */
export const unityFinishes: readonly string[] = ['hero', CLASSIC_SURFACES_FINISH];

/** What the Unity stage draws, known before the player loads. */
export const unityCapabilities: Capabilities = {
  finishes: unityFinishes,
  poseLayers: true,
  ...unityGraphics,
};
