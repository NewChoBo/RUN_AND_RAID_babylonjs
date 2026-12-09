import type {
  PracticeFrame,
  PracticeModels,
  PracticeSceneSource,
} from '#presentation/field/practice-frame.ts';

import type { RenderRuntime } from '@run-and-raid/engine-core/render-runtime.ts';
import type { StageViewOptions } from './stage-options.ts';

/** The running practice session every practice renderer reads. */
export type PracticeViewSource = PracticeSceneSource;

export type CreatePracticeView = (
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  source: PracticeViewSource,
  options: StageViewOptions,
) => PracticeView | Promise<PracticeView>;

/** A renderer draws the frames it is given. Aim and overlay questions never reach it. */
export interface PracticeView extends Pick<RenderRuntime, 'startRendering'> {
  readonly models: PracticeModels;
  present(frame: PracticeFrame): void;
}
