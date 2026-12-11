import type { Capabilities } from '@run-and-raid/engine-core/contract/driver.ts';

/**
 * The look features and graphics interfaces Unity offers: sun shadows near or wide, bloom and
 * vignette, multisampling, grading, the rim light and the heroes' material finish. The player
 * picks no graphics interface. No engine import, for settings screens.
 */
export const unityGraphics = {
  features: ['shadows', 'postProcessing', 'antialiasing', 'grading', 'rimLight', 'characterFinish'],
  apis: [],
} as const satisfies Pick<Capabilities, 'features' | 'apis'>;

/**
 * The `ModelSpec.finish` keys the Unity stage applies (engines/unity/Assets/Scripts/StageFinish.cs):
 * the hero finish (`HERO_MODEL_FINISH`), named here because this adapter reads no presentation.
 */
export const unityFinishes: readonly string[] = ['hero'];
