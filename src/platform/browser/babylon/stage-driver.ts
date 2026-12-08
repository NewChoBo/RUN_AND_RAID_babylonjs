import { aimLane } from './customs/aim-lane.ts';
import { visionVeil } from './customs/veil.ts';
import { heroFinish } from './customs/hero-finish.ts';
import { raidCustoms } from './raid/raid-course.ts';
import { survivalCombat } from './survivors/survival-combat.ts';
import { createBabylonDriver } from '@run-and-raid/engine-driver-babylon/babylon-driver.ts';

/**
 * The Babylon driver with the custom draws and model finishes this game registers. A custom draw
 * is made with each stage, so each mode has a driver with only its own.
 */
export const babylonStageDriver = createBabylonDriver({
  customs: [survivalCombat, aimLane, visionVeil],
  finishes: [heroFinish],
});

export const babylonFieldDriver = createBabylonDriver({ finishes: [heroFinish] });

export const babylonRaidDriver = createBabylonDriver({
  customs: [...raidCustoms, aimLane],
  finishes: [heroFinish],
});
