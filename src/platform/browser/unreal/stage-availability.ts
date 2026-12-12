import type { StageRequirements } from '@run-and-raid/engine-core/contract/driver.ts';
import {
  bakedAll,
  meetsCapabilities,
} from '@run-and-raid/engine-core/runtime/stage-requirements.ts';
import { unrealCapabilities } from './graphics.ts';
import { unrealHost, unrealLocalPage } from './unreal-link.ts';

/**
 * Whether the Unreal host can draw a stage here: a page served from this machine, a host that
 * answers on it, the capabilities the stage asks for, and every file the stage cannot be drawn
 * without among the files the host baked (engines/unreal/setup.ps1), as its `hello` lists.
 */
export async function unrealStageAvailable(requirements: StageRequirements) {
  if (!meetsCapabilities(unrealCapabilities, requirements) || !unrealLocalPage()) return false;
  const host = await unrealHost();
  return !!host && bakedAll(requirements, host.assets);
}
