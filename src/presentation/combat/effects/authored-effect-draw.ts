import type { EffectDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { EffectSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import { effectFrameRate } from '@run-and-raid/fx/catalog.ts';
import {
  effectDraws,
  effectLength,
  effectSpecs,
  type EffectPlaying,
} from '@run-and-raid/fx/play.ts';
import { effectCatalog } from '#content/effects/effects.ts';
import { authoredCombatHz } from '#game/session/tick-time.ts';

/** A playing of one of the game's authored effects, timed in game ticks. */
export interface AuthoredEffectPlay extends Omit<EffectPlaying, 'frame'> {
  /** Ticks since it began, with the part of a tick between two ticks. */
  readonly age: number;
}

/** The game's authored effect at its moment: a draw for each part now playing. */
export const authoredEffectDraws = ({ age, ...play }: AuthoredEffectPlay): EffectDraw[] =>
  effectDraws(effectCatalog, { ...play, frame: (age * effectFrameRate) / authoredCombatHz });

/** How many ticks an authored effect plays, rounded up. */
export const authoredEffectTicks = (id: string) =>
  Math.ceil((effectLength(effectCatalog, id) * authoredCombatHz) / effectFrameRate);

/** The files a stage loads before frames name the effect. */
export const authoredEffectSpecs = (id: string): EffectSpec[] => effectSpecs(effectCatalog, id);
