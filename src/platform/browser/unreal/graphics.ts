import type { Capabilities } from '@run-and-raid/engine-core/contract/driver.ts';

/**
 * The look features the Unreal host applies with the engine's own settings
 * (engines/unreal RaidStageActor): sun shadows near or wide, bloom and vignette, temporal
 * antialiasing, the grade of the chosen strength and the rim light. Its `hello` announces the
 * same. The page picks no graphics interface. No engine import, for settings screens.
 */
export const unrealGraphics = {
  features: ['shadows', 'postProcessing', 'antialiasing', 'grading', 'rimLight'],
  apis: [],
} as const satisfies Pick<Capabilities, 'features' | 'apis'>;

/**
 * What the Unreal stage draws, known before the host is reached. It applies no model finish and
 * draws no parts or paints on models, so stages whose models carry them are drawn elsewhere.
 */
export const unrealCapabilities: Capabilities = {
  finishes: [],
  poseLayers: true,
  modelParts: false,
  ...unrealGraphics,
};
