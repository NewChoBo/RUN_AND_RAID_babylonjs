import type { CombatAim, CombatTarget, Skill } from '../combat/combat-state.ts';
import type { SurvivalPosition } from './field-movement.ts';

export const survivalSkills = ['q', 'w', 'e', 'r'] as const;
export type SurvivalSkill = (typeof survivalSkills)[number];
export type PracticeEncounter = 'practice' | 'slime';

export interface PracticeInput {
  move: SurvivalPosition;
  aim?: SurvivalPosition;
  target?: SurvivalPosition;
  jump: boolean | 'hold' | 'release';
  auto: boolean;
  shoot: boolean;
  skill?: SurvivalSkill;
  skillTarget?: number;
  repeat?: true;
}

export interface PracticeSnapshot {
  readonly tick: number;
  readonly runners: readonly Readonly<
    SurvivalPosition & { hp: number; kills: number; cooldowns: readonly number[] }
  >[];
  readonly height: number;
  readonly damage: number;
  readonly action:
    | Readonly<{
        id: number;
        skill: Skill | 'basic';
        tick: number;
        releaseTick?: number;
        target?: CombatTarget;
      }>
    | undefined;
  readonly hits: readonly Readonly<{
    from: number | null;
    target: CombatTarget;
    amount: number;
    skill?: Skill | 'basic';
  }>[];
}

/** World-space inputs and copied tick state shared by the browser and native hosts. */
export interface PracticeSession {
  readonly playerSlot: number;
  readonly rulesVersion: number;
  readonly tickRate: number;
  step(input: PracticeInput): void;
  releaseControls(): void;
  previewSkill(slot: Skill, point: SurvivalPosition | null, target?: number): CombatAim;
  previewRepeat(slot: Skill): CombatAim | null;
  readSnapshot(): PracticeSnapshot;
}
