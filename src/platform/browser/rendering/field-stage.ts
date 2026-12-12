import type { CombatAim, CombatPoint, HealthChange } from '#game/combat/combat-state.ts';
import type { FieldFrameInput } from '#presentation/actors/field-look.ts';
import type { FieldReticle } from '#presentation/combat/aim/field-reticle.ts';
import type { ProjectedPoint, ScreenPoint } from '@run-and-raid/engine-core/viewport.ts';
import type { BattleRenderer } from '../device/battle-settings.ts';

type FieldCaster = CombatPoint & { readonly slot?: number };

/** World-space answers and frames a playable field exchanges with a renderer. */
export interface FieldStage extends FieldReticle {
  present(input: FieldFrameInput): void;
  showAim(aim: CombatAim | null): void;
  aimAt(cursor: ScreenPoint, caster?: FieldCaster): CombatPoint | undefined;
  placement(
    cursor: ScreenPoint,
    caster: FieldCaster,
    range: number,
  ): { point: CombatPoint; limitedCursor?: ScreenPoint } | undefined;
  pickTarget(
    cursor: ScreenPoint,
    radius: number,
    eligible: (slot: number) => boolean,
  ): number | undefined;
  projectHealthChange(change: HealthChange): ProjectedPoint | null;
  /** The seen ground as a normalized screen ellipse, for the fog drawn over the field. */
  fogOnScreen(): { x: number; y: number; rx: number; ry: number } | null;
}

type DrawField = (stage: FieldStage) => void;

export interface FieldRenderHost {
  readonly stage?: FieldStage;
  readonly renderer?: BattleRenderer;
  readonly offered: readonly BattleRenderer[];
  focus(): void;
  /**
   * Open the renderer the player chose, or the fallback one. When the chosen one comes up later,
   * `change` moves the session to it.
   */
  open(
    prepare: DrawField,
    frame: DrawField,
    change?: (renderer: BattleRenderer) => Promise<void>,
  ): Promise<void>;
  switchTo(renderer: BattleRenderer, prepare: DrawField, frame: DrawField): Promise<void>;
}
