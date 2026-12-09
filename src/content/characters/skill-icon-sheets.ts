import type { HeroKit } from '#game/heroes/hero-id.ts';

interface SkillIconSheet {
  /** Number of icons in the sheet. */
  readonly count: number;
  /** Icon of each skill button (Q, W, E, R). */
  readonly slots: readonly [number, number, number, number];
  /** Icons while the hero's shield mode is on. */
  readonly shieldSlots?: readonly [number, number, number, number];
}

/** A sheet holds the passive at 0 and the four skills after it. */
export const standardSkillIconSheet: SkillIconSheet = { count: 5, slots: [1, 2, 3, 4] };

/** Kits whose sheet differs from the standard one. */
export const skillIconSheets: Partial<Record<HeroKit, SkillIconSheet>> = {
  // Magnus has a second set for shield mode. The fourth button names the mode the player will enter.
  magnus: { count: 9, slots: [1, 2, 3, 8], shieldSlots: [5, 6, 7, 4] },
};

export const skillIconSheet = (kit: HeroKit) => skillIconSheets[kit] ?? standardSkillIconSheet;
