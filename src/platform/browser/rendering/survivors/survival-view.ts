import type {
  SurvivalFrame,
  SurvivalModels,
  SurvivalSceneSource,
} from '#presentation/survivors/survival-frame.ts';

import type { RenderRuntime } from '@run-and-raid/engine-core/render-runtime.ts';
import type { StageViewOptions } from '../stage-options.ts';

/** The running practice session every survival renderer reads. */
export type SurvivalViewSource = SurvivalSceneSource;

export type CreateSurvivalView = (
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  source: SurvivalViewSource,
  options: StageViewOptions,
) => SurvivalView | Promise<SurvivalView>;

/** A renderer draws the frames it is given. Aim and overlay questions never reach it. */
export interface SurvivalView extends Pick<RenderRuntime, 'startRendering'> {
  readonly models: SurvivalModels;
  present(frame: SurvivalFrame): void;
}

export type { FieldStage as SurvivalStage } from '../field-stage.ts';
