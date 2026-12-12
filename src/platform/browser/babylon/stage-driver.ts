import { createBabylonDriver } from '@run-and-raid/engine-driver-babylon/babylon-driver.ts';

/**
 * The Babylon driver. Authored effects play through the Effekseer web runtime served from
 * `public/vendor/`, which loads only when a stage warms an effect (experiment X1).
 */
export const babylonStageDriver = createBabylonDriver({
  effekseer: './vendor/effekseer-for-web/1.80.8/',
});
