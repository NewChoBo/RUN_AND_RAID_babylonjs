import { createBabylonDriver } from '@run-and-raid/engine-driver-babylon/babylon-driver.ts';
import { heroFinish } from '../customs/hero-finish.ts';
import { raidCustoms } from './raid-course.ts';

/** The Babylon driver with the raid's custom draws. */
export const babylonRaidDriver = createBabylonDriver({
  customs: raidCustoms,
  finishes: [heroFinish],
});
