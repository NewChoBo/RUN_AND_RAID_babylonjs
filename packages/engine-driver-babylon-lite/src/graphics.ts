import type { Capabilities } from '@run-and-raid/engine-core/contract/driver.ts';

/**
 * The look features and graphics interfaces Babylon Lite offers. Lite draws with WebGPU only and
 * applies none of the look features yet. No SDK import, for settings screens.
 */
export const liteGraphics = {
  features: [],
  apis: ['webgpu'],
} as const satisfies Pick<Capabilities, 'features' | 'apis'>;
