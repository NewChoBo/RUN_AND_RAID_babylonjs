import type { DirectBasicAttack } from '#game/combat/combat-match.ts';
import type { CombatPoint } from '#game/combat/combat-state.ts';
import type { FieldLook } from '#presentation/actors/field-look.ts';

/** Controls a mode brings to a field encounter. Attacks are sampled once per simulation tick. */
export interface FieldCombatMode {
  title(): string;
  keyboardHint(): string;
  controls(
    surface: HTMLElement,
    signal: AbortSignal,
    enabled: () => boolean,
    aimShot: () => DirectBasicAttack | undefined,
  ): {
    heading(): number;
    look(): FieldLook;
    direction(right: number, forward: number): CombatPoint;
    attack(): void;
    takeAttack(): DirectBasicAttack | undefined;
    clear(): void;
  };
}
