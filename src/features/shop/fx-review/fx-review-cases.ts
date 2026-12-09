import type { Skill } from '#game/combat/combat-state.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';

/** What a skill needs around its cast before its effect shows in a measurement run. */
interface FxMeasurementCase {
  /** Cast Q first and wait this many ticks. */
  readonly leadQTicks?: number;
  /** The target answers with its W so the skill's counter fires. */
  readonly provoked?: boolean;
  /** The effect rides on the basic attack after the cast. */
  readonly onBasic?: boolean;
  /** How the cast is entered, where the skill rule alone does not say it. */
  readonly aimLabel?: string;
}

export const fxMeasurementCases: Partial<
  Record<HeroId, Partial<Record<Skill, FxMeasurementCase>>>
> = {
  hof: { 3: { leadQTicks: 40 } },
  froze: { 1: { leadQTicks: 22 }, 2: { provoked: true } },
  rildin: { 1: { provoked: true } },
  kali: { 1: { onBasic: true } },
  magnus: { 3: { aimLabel: '즉발 · 모드 전환' } },
  vallet: { 2: { aimLabel: '즉발 · 재입력 착지' } },
};

export const fxMeasurementCase = (hero: HeroId, skill: Skill | 'basic'): FxMeasurementCase =>
  (skill === 'basic' ? undefined : fxMeasurementCases[hero]?.[skill]) ?? {};

/** Heroes whose basic attack is recorded against the wagon in the remake clips. */
export const wagonBasicRecordings: readonly HeroId[] = ['longshot', 'jade'];
