import type { CombatAim, HealthChange } from '#game/combat/combat-state.ts';
import type { SurvivalPosition } from '#game/survivors/field-movement.ts';
import type {
  SurvivalFrame,
  SurvivalFrameInput,
  SurvivalModels,
  SurvivalSceneSource,
} from '#presentation/survivors/survival-frame.ts';

import type { ProjectedPoint, ScreenPoint } from '@run-and-raid/engine-core/viewport.ts';
import type { RenderRuntime } from '@run-and-raid/engine-core/render-runtime.ts';
import type { StageViewOptions } from '../stage-options.ts';
import type { FieldReticle } from '#presentation/combat/aim/field-reticle.ts';
import type { SurvivalCaster } from '#presentation/survivors/survival-aim.ts';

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

/** The survival field as the mode screen uses it, whichever renderer draws it. */
export interface SurvivalStage extends FieldReticle {
  present(input: Omit<SurvivalFrameInput, 'aim' | 'reducedMotion'>): void;
  showAim(aim: CombatAim | null): void;
  aimAt(cursor: ScreenPoint, caster?: SurvivalCaster): SurvivalPosition | undefined;
  placement(
    cursor: ScreenPoint,
    caster: SurvivalCaster,
    range: number,
  ): { point: SurvivalPosition; limitedCursor?: ScreenPoint } | undefined;
  pickTarget(
    cursor: ScreenPoint,
    radius: number,
    eligible: (slot: number) => boolean,
  ): number | undefined;
  projectHealthChange(change: HealthChange): ProjectedPoint | null;
  /** The seen ground as a normalized screen ellipse, for the fog drawn over the field. */
  fogOnScreen(): { x: number; y: number; rx: number; ry: number } | null;
}
