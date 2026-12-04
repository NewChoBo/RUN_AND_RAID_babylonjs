import { aimLane } from './customs/aim-lane.ts';
import { heroFinish } from './customs/hero-finish.ts';
import { survivalCombat } from './customs/survival-combat.ts';
import { createBabylonDriver } from '@run-and-raid/engine-driver-babylon/babylon-driver.ts';

/** The Babylon driver with the custom draws and model finishes this game registers. */
export const babylonStageDriver = createBabylonDriver({
  customs: [survivalCombat, aimLane],
  finishes: [heroFinish],
});
