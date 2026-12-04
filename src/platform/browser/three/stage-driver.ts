import { SURVIVAL_COMBAT_FX } from '#presentation/survivors/survival-scene.ts';
import { survivalCombatFx } from './combat/combat-custom.ts';
import { createThreeDriver } from './driver/three-driver.ts';

/** The Three driver with the custom draws this game registers. */
export const threeStageDriver = createThreeDriver({ [SURVIVAL_COMBAT_FX]: survivalCombatFx });
