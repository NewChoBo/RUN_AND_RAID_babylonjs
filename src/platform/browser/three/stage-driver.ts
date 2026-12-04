import { createThreeDriver } from './driver/three-driver.ts';

/** The Three driver. This game registers no custom draws: it shows every fallback. */
export const threeStageDriver = createThreeDriver();
