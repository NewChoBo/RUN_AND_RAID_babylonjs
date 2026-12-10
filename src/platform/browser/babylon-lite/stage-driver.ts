import { createBabylonLiteDriver } from '@run-and-raid/engine-driver-babylon-lite/lite-driver.ts';

/** The Babylon Lite driver. It registers no custom draws, so every one shows its fallback. */
export const babylonLiteStageDriver = createBabylonLiteDriver();
