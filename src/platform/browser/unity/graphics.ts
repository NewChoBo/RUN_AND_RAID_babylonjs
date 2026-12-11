import type { Capabilities } from '@run-and-raid/engine-core/contract/driver.ts';

/**
 * The look features and graphics interfaces Unity offers: it grades the field by strength and lets
 * the player pick neither feature nor interface. No engine import, for settings screens.
 */
export const unityGraphics = {
  features: ['grading'],
  apis: [],
} as const satisfies Pick<Capabilities, 'features' | 'apis'>;
