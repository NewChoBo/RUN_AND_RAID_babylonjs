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
import type { GraphicsLevel, GraphicsStrength } from '../device/battle-settings.ts';

/** The running practice session every survival renderer reads. */
export type SurvivalViewSource = SurvivalSceneSource;

/** Device and debug choices the host reads for a renderer. */
export interface SurvivalViewOptions {
  /** Read when needed: the settings menu can change them during a session. */
  readonly quality: () => GraphicsLevel;
  readonly strength: () => GraphicsStrength;
  /** Keep the drawing buffer readable for screenshots. */
  readonly capture: boolean;
  /** Comma-separated look features to switch off for comparison. */
  readonly lookOff: string;
  /** Ask a renderer that can for WebGPU, and fail rather than fall back. */
  readonly webgpu: boolean;
}

export type CreateSurvivalView = (
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  source: SurvivalViewSource,
  options: SurvivalViewOptions,
) => SurvivalView | Promise<SurvivalView>;

/** A renderer draws the frames it is given. Aim and overlay questions never reach it. */
export interface SurvivalView extends Pick<RenderRuntime, 'startRendering'> {
  readonly models: SurvivalModels;
  present(frame: SurvivalFrame): void;
}

/** The survival field as the mode screen uses it, whichever renderer draws it. */
export interface SurvivalStage {
  present(input: Omit<SurvivalFrameInput, 'aim' | 'reducedMotion'>): void;
  showAim(aim: CombatAim | null): void;
  aimAt(cursor: ScreenPoint): SurvivalPosition | undefined;
  placement(
    cursor: ScreenPoint,
    caster: SurvivalPosition,
    range: number,
  ): { point: SurvivalPosition; limitedCursor?: ScreenPoint } | undefined;
  pickTarget(
    cursor: ScreenPoint,
    radius: number,
    eligible: (slot: number) => boolean,
  ): number | undefined;
  projectHealthChange(change: HealthChange): ProjectedPoint | null;
}
