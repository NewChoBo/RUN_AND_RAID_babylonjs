import { createBabylonModelPreview } from '../babylon/model-preview-loader.ts';

export interface PreviewClip {
  readonly name: string;
  playLoop(): void;
}

export interface ModelPreview {
  clear(): void;
  load(
    url: string,
    request: {
      manualAnimation?: boolean;
      ready(clips: readonly PreviewClip[]): void;
      failed(): void;
    },
  ): Promise<void>;
}

export function createModelPreview(
  canvas: HTMLCanvasElement,
  visible: () => boolean,
  background?: readonly [number, number, number],
): ModelPreview {
  return createBabylonModelPreview(canvas, visible, background);
}
