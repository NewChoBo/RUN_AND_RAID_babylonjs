import { createBridgeStageDriver } from '../rendering/bridge-stage.ts';
import { unrealCapabilities } from './graphics.ts';
import { unrealStageAvailable } from './stage-availability.ts';
import { startUnreal } from './unreal-link.ts';

/** Draws the engine contract in the Unreal host on this machine, over the shared bridge driver. */
export const unrealStageDriver = createBridgeStageDriver({
  id: 'unreal',
  name: 'Unreal',
  capabilities: unrealCapabilities,
  available: unrealStageAvailable,
  start: startUnreal,
});
