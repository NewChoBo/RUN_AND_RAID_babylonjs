import { heroFinish } from './finishes/hero-finish.ts';
import { createBabylonDriver } from '@run-and-raid/engine-driver-babylon/babylon-driver.ts';

/** The Babylon driver with the model finishes this game registers. */
export const babylonStageDriver = createBabylonDriver({ finishes: [heroFinish] });

export const babylonFieldDriver = babylonStageDriver;
