import type { FieldMapId } from '#content/terrain/field-maps.ts';
import type { FieldEntry } from './field-picker.ts';
import type { DirectBasicAttack } from '#game/combat/combat-match.ts';
import type { FieldAttackControl, FieldInput, FieldSkill } from '#game/session/field-session.ts';
import type { FieldReticle, SkillAimSource } from '#presentation/combat/aim/field-reticle.ts';
import type { CombatPoint, Skill } from '#game/combat/combat-state.ts';
import type { FieldLook } from '#presentation/actors/field-look.ts';

export interface FieldSkillOrder {
  skill: FieldSkill;
  target?: CombatPoint;
  index?: number;
  direction?: FieldInput['skillDirection'];
  repeat?: true;
}

/** Controls a mode brings to a field encounter. Attacks are sampled once per simulation tick. */
export interface FieldCombatMode {
  readonly attacks: FieldAttackControl;
  quickCast(source: SkillAimSource, stage: FieldReticle, slot: Skill): FieldSkillOrder | undefined;
  title(): string;
  keyboardHint(): string;
  controls(
    surface: HTMLElement,
    signal: AbortSignal,
    enabled: () => boolean,
    aimShot: () => DirectBasicAttack | undefined,
    releaseInput: () => void,
  ): {
    playing(): boolean;
    refresh(): void;
    heading(): number;
    look(): FieldLook;
    direction(right: number, forward: number): CombatPoint;
    attack(): void;
    takeAttack(): DirectBasicAttack | undefined;
    clear(): void;
  };
}

/** A playable encounter supplies its arena and rules. The selected mode supplies its controls. */
export interface FieldScenario {
  title(): string;
  play(entry: FieldEntry, map: FieldMapId | undefined, mode: FieldCombatMode): Promise<() => void>;
}
