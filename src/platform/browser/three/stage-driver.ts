import { createThreeDriver } from '@run-and-raid/engine-driver-three/three-driver.ts';
import { visionVeil } from './customs/veil.ts';

/** The Three driver with the custom draws this game registers. Others show their fallbacks. */
export const threeStageDriver = createThreeDriver([visionVeil]);
