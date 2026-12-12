import type { StageRequirements } from '@run-and-raid/engine-core/contract/driver.ts';
import { meetsCapabilities } from '@run-and-raid/engine-core/runtime/stage-requirements.ts';
import { unityDesktop } from '../rendering/native-shell.ts';
import { unityCapabilities } from './graphics.ts';

/**
 * The list of files the Unity build carries, written by engines/unity/setup.ps1 beside the build
 * (`StreamingAssets/stage-assets.json`) and served next to the app. On Windows the shared UI
 * carries a copy at the same address.
 */
export const UNITY_ASSET_MANIFEST = './unity/survival/StreamingAssets/stage-assets.json';

/**
 * The name the Unity build keeps a file under: its path below the app's `public` folder, such as
 * `assets/monsters/green-blob.glb`. Files from anywhere else, such as a player's own models, are
 * not in the build. engines/unity/Assets/Scripts/StageAssets.cs reads addresses the same way.
 */
export function bakedAssetKey(url: string) {
  const path = url.split(/[?#]/, 1)[0]!;
  const found = /(?:^|\/)(assets\/[^/].*)$/.exec(path)?.[1];
  if (!found) return undefined;
  try {
    return decodeURIComponent(found);
  } catch {
    return undefined;
  }
}

let baked: Promise<ReadonlySet<string>> | undefined;
/** The files the build carries. A build without a list carries none. */
function bakedAssets() {
  const probe = (baked ??= fetch(new URL(UNITY_ASSET_MANIFEST, document.baseURI).href).then(
    async (response) => {
      if (!response.ok) return new Set<string>();
      const { files } = (await response.json()) as { files?: unknown };
      return new Set(Array.isArray(files) ? files.filter((file) => typeof file === 'string') : []);
    },
    () => {
      // A network error says nothing about the build: ask again next time.
      if (baked === probe) baked = undefined;
      return new Set<string>();
    },
  ));
  return probe;
}

/**
 * Whether the Unity player can draw a stage here: the desktop shell or a deployed web build, the
 * capabilities the stage asks for, and every file it cannot be drawn without in the build.
 */
export async function unityStageAvailable(requirements: StageRequirements) {
  if (!meetsCapabilities(unityCapabilities, requirements)) return false;
  if (!unityDesktop) {
    const { unityWebAvailable } = await import('./unity-web.ts');
    if (!(await unityWebAvailable())) return false;
  }
  if (requirements.files.length === 0) return true;
  const files = await bakedAssets();
  return requirements.files.every(({ url }) => {
    const key = bakedAssetKey(url);
    return key !== undefined && files.has(key);
  });
}
