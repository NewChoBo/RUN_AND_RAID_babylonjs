import type { AnimationGroup, AssetContainer, LoadAssetContainerOptions } from '@babylonjs/core';
import type { createView } from './model-preview.ts';

interface PreviewRequest {
  options?: LoadAssetContainerOptions;
  ready(clips: readonly AnimationGroup[]): void;
  failed(): void;
}

export function createModelPreview(
  canvas: HTMLCanvasElement,
  visible: () => boolean,
  background?: readonly [number, number, number],
) {
  let generation = 0;
  let current: AssetContainer | undefined;
  let view: ReturnType<typeof createView> | undefined;

  function clear() {
    generation++;
    current?.dispose();
    current = undefined;
  }

  async function load(url: string, { options, ready, failed }: PreviewRequest) {
    clear();
    const id = generation;
    try {
      const { createView, frameModel, LoadAssetContainerAsync } =
        await import('./model-preview.ts');
      if (id !== generation) return;
      const preview = (view ??= createView(canvas, visible, background));
      preview.engine.resize();
      const model = await LoadAssetContainerAsync(url, preview.scene, options);
      if (id !== generation) {
        model.dispose();
        return;
      }
      current = model;
      model.addAllToScene();
      frameModel(preview, model);
      ready(model.animationGroups);
    } catch {
      if (id !== generation) return;
      clear();
      failed();
    }
  }

  return { clear, load };
}
