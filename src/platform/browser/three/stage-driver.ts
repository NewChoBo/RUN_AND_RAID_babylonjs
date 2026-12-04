import { createThreeDriver } from '@run-and-raid/engine-driver-three/three-driver.ts';

/** The Three driver. This game registers no custom draws: it shows every fallback. */
export const threeStageDriver = createThreeDriver();
