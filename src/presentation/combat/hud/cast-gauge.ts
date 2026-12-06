import type { CombatView } from '#game/combat/combat-match.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import { authoredCombatHz } from '#game/session/tick-time.ts';

/** A windup shorter than this, in ticks at 30 Hz, is over before a gauge could be read. */
const shortestShown = 5;

export interface CastGauge {
  readonly skill: Skill;
  /** How far along the windup is, from 0 to 1. */
  readonly fraction: number;
  /** Match time left until the skill is released. */
  readonly remainingSeconds: number;
}

/**
 * The cast gauge of a runner: which skill they are winding up and how far along it is, from 0 to
 * 1. Nothing while they are not winding up a skill, or once the windup was broken. A HUD shows
 * it for the player, the way the original showed a bar with the skill's icon while a skill with
 * a cast time was being cast.
 */
export function castGauge(
  view: Pick<CombatView, 'actions' | 'runners' | 'tick'>,
  slot: number,
  subtick = 0,
): CastGauge | undefined {
  const runner = view.runners[slot];
  if (!runner || runner.respawn) return;
  const now = view.tick + subtick;
  for (let index = view.actions.length - 1; index >= 0; index--) {
    const cue = view.actions[index]!;
    if (cue.slot !== slot || cue.skill === 'basic') continue;
    const release = cue.releaseTick;
    if (release === undefined || cue.cancelledAt !== undefined) return;
    const windup = release - cue.tick;
    if (now < cue.tick || now >= release) return;
    if ((windup * authoredCombatHz) / runner.tickRate < shortestShown) return;
    return {
      skill: cue.skill,
      fraction: (now - cue.tick) / windup,
      remainingSeconds: (release - now) / runner.tickRate,
    };
  }
}
