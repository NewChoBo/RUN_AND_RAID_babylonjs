import type { FieldInput, FieldSkill } from '../session/field-session.ts';

/**
 * What the field holds: training dummies, one slime, a run, or dummies on the proving ground
 * with height and obstacles (`terrain`).
 */
export type PracticeEncounter = 'practice' | 'slime' | 'run' | 'terrain' | 'map-battle';

/** The field's input, with a run's own choices. */
export interface PracticeInput extends FieldInput {
  /** Spend a skill point on this skill (a run only). */
  upgrade?: FieldSkill;
  /** Take the augment at this place among those offered (a run only). */
  choose?: number;
}
