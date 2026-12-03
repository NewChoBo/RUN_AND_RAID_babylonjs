import type { CombatView } from '#game/combat/combat-match.ts';
import type {
  CombatAction,
  CombatAim,
  CombatantView,
  CombatTarget,
  HealthChange,
} from '#game/combat/combat-state.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import type { SurvivalPosition } from '#game/survivors/field-movement.ts';
import type { PracticeEncounter, PracticeSession } from '#game/survivors/practice-session.ts';

import type { ScreenPoint } from '#engine-interface/viewport.ts';
import type { RenderRuntime } from '#engine-interface/render-runtime.ts';

export interface SurvivalViewSource extends Pick<PracticeSession, 'playerSlot'> {
  readonly hero: HeroId;
  readonly encounter: PracticeEncounter;
  readonly combatView: CombatView;
  readonly action: CombatAction | undefined;
  positionAfter(runner: CombatantView, ticks: number): SurvivalPosition;
  actionTargetPoint(slot: number, target: CombatTarget): Readonly<SurvivalPosition> | undefined;
}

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
