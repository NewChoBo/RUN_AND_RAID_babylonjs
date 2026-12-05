/**
 * Experience to go from `level` to the next. 5 to reach level 2, then 10 more each level up to
 * 20, 13 more each up to 40 and 16 more after, with a step of 600 at 20 and 2 400 at 40. The
 * shape follows the genre's reference (docs/architecture/modes/survivors.md); the run tunes the
 * numbers with `scale`.
 */
export function experienceToLevel(level: number, scale = 1) {
  let need = 5;
  for (let at = 2; at <= level; at++) need += at <= 20 ? 10 : at <= 40 ? 13 : 16;
  if (level === 20) need += 600;
  if (level === 40) need += 2400;
  return Math.round(need * scale);
}

export interface ExperienceState {
  level: number;
  /** Experience gathered toward the next level. */
  experience: number;
}

/** Add `amount` and level up as often as it allows. Returns how many levels were gained. */
export function gainExperience(state: ExperienceState, amount: number, scale = 1) {
  let gained = 0;
  state.experience += amount;
  for (;;) {
    const need = experienceToLevel(state.level, scale);
    if (state.experience < need) return gained;
    state.experience -= need;
    state.level++;
    gained++;
  }
}
