import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup.js';
import type { AssetContainer } from '@babylonjs/core/assetContainer.js';
import type { ModelPreview } from '../rendering/model-preview.ts';
import type { createView } from './model-preview.ts';

export function createBabylonModelPreview(
  canvas: HTMLCanvasElement,
  visible: () => boolean,
  background?: readonly [number, number, number],
): ModelPreview {
  let generation = 0;
  let current: AssetContainer | undefined;
  let playing: AnimationGroup | undefined;
  let view: ReturnType<typeof createView> | undefined;

  function clear() {
    generation++;
    current?.dispose();
    current = undefined;
    playing = undefined;
  }

  const load: ModelPreview['load'] = async (url, { manualAnimation, ready, failed }) => {
    clear();
    const id = generation;
    try {
      const { createView, frameModel, LoadAssetContainerAsync } =
        await import('./model-preview.ts');
      if (id !== generation) return;
      const preview = (view ??= createView(canvas, visible, background));
      preview.engine.resize();
      const model = await LoadAssetContainerAsync(
        url,
        preview.scene,
        manualAnimation ? { pluginOptions: { gltf: { animationStartMode: 0 } } } : undefined,
      );
      if (id !== generation) {
        model.dispose();
        return;
      }
      current = model;
      model.addAllToScene();
      frameModel(preview, model);
      ready(
        model.animationGroups
          .filter((group) => group.targetedAnimations.length)
          .map((group) => ({
            name: group.name,
            playLoop() {
              if (current !== model) return;
              // Restore tracks that the next clip does not animate.
              playing?.reset();
              playing?.stop(true);
              playing = group;
              group.start(true);
            },
          })),
      );
    } catch {
      if (id !== generation) return;
      clear();
      failed();
    }
  };

  return { clear, load };
}
