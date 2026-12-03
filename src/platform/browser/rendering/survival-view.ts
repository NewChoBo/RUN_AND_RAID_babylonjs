import type { CombatAim, HealthChange } from '#game/combat/combat-state.ts';
import type { SurvivalPosition } from '#game/survivors/field-movement.ts';
import type { SurvivalSceneSource } from '#presentation/survivors/survival-scene-frame.ts';

import type { ScreenPoint } from '#engine-interface/viewport.ts';
import type { RenderRuntime } from '#engine-interface/render-runtime.ts';

/** The running practice session every survival renderer reads. */
export type SurvivalViewSource = SurvivalSceneSource;

export type CreateSurvivalView = (
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  source: SurvivalViewSource,
) => SurvivalView | Promise<SurvivalView>;

export interface SurvivalView extends Pick<RenderRuntime, 'startRendering'> {
  draw(
    position: SurvivalPosition,
    delta: SurvivalPosition,
    height: number,
    seconds: number,
    dt: number,
    subtick: number,
  ): void;
  aimAt(clientX: number, clientY: number): SurvivalPosition | undefined;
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
  showAim(aim: CombatAim | null): void;
  projectHealthChange(change: HealthChange): { x: number; y: number } | null;
}
