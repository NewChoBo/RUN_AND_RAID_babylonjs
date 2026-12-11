import type { Capabilities } from '@run-and-raid/engine-core/contract/driver.ts';
import { graphicsApis, graphicsFeatures } from '@run-and-raid/engine-core/contract/options.ts';

/** The look features and graphics interfaces Babylon offers. No SDK import, for settings screens. */
export const babylonGraphics = {
  features: graphicsFeatures,
  apis: graphicsApis,
} as const satisfies Pick<Capabilities, 'features' | 'apis'>;
