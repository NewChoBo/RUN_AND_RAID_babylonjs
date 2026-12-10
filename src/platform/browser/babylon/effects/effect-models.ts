import { LoadAssetContainerAsync, type AssetContainer, type Scene } from '@babylonjs/core';
import { warmMeshes } from '@run-and-raid/engine-driver-babylon/warm-scene.ts';

const sceneModels = new WeakMap<Scene, Map<string, Promise<AssetContainer>>>();

/**
 * A model an effect places in the world, such as a turret, loaded once for the scene. Effects
 * instantiate copies of it; the scene disposes it.
 */
export function loadEffectModel(scene: Scene, url: string) {
  let models = sceneModels.get(scene);
  if (!models) {
    const owned = (models = new Map<string, Promise<AssetContainer>>());
    sceneModels.set(scene, owned);
    scene.onDisposeObservable.addOnce(() => {
      for (const model of owned.values())
        void model.then(
          (container) => container.dispose(),
          () => {},
        );
      owned.clear();
    });
  }
  let load = models.get(url);
  if (!load) {
    load = LoadAssetContainerAsync(url, scene, {
      pluginOptions: { gltf: { animationStartMode: 0 } },
    });
    models.set(url, load);
    // A failed load is tried again the next time it is asked for.
    void load.catch(() => models.delete(url));
  }
  return load;
}

/** Load an effect model and compile its materials, while the match loads. */
export async function warmEffectModel(scene: Scene, url: string) {
  try {
    const container = await loadEffectModel(scene, url);
    if (!scene.isDisposed) await warmMeshes(container.meshes);
  } catch (error) {
    // The effect tries again when it is drawn and keeps its stand-in until then.
    if (!scene.isDisposed) console.warn('Could not load effect model', url, error);
  }
}
