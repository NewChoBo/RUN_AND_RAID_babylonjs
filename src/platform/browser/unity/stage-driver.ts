import type { EngineDriver } from '@run-and-raid/engine-core/contract/driver.ts';
import { createBridgeStageDriver, type StartBridge } from '../rendering/bridge-stage.ts';
import { unityDesktop } from '../rendering/native-shell.ts';
import { unityCapabilities } from './graphics.ts';
import { unityStageAvailable } from './stage-availability.ts';

/** The player in the page on the web, or beside the shared UI on Windows. */
const startUnity: StartBridge = async (canvas, events, pixelRatio, signal) =>
  unityDesktop
    ? (await import('./unity-desktop.ts')).startUnityDesktop(canvas, events, signal)
    : (await import('./unity-web.ts')).startUnityWeb(canvas, events, pixelRatio, signal);

/** Draws the engine contract in the Unity player, over the shared bridge driver. */
export function createUnityStageDriver(start: StartBridge): EngineDriver<HTMLCanvasElement> {
  return createBridgeStageDriver({
    id: 'unity',
    name: 'Unity',
    capabilities: unityCapabilities,
    available: unityStageAvailable,
    start,
  });
}

export const unityStageDriver = createUnityStageDriver(startUnity);
