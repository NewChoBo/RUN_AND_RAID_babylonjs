import type { CombatPoint, CombatTarget, Skill } from '../combat-state.ts';
import type { ShotDirection } from '../projectiles/projectile-contact.ts';

/**
 * How long a skill pressed too early is held. A press while another throw is still in the hand,
 * or just before the skill's own cooldown ends, casts as soon as it can instead of being lost or
 * cancelling the throw. Only the latest press is held, and it is checked again when it casts.
 * Fighting and action games keep a buffer of a few frames; MOBAs queue a cast pressed during
 * another's cast time. docs/architecture/COMBAT.md#스킬-입력
 */
export const CAST_BUFFER_SECONDS = 0.25;

/**
 * A wind-up no longer than this is a cast time: a skill pressed during it waits for the release
 * instead of cancelling it. A longer wind-up is a charge, and another skill still cuts it short,
 * except in its last `CAST_BUFFER_SECONDS`.
 */
export const CAST_TIME_SECONDS = 0.5;

export interface BufferedCast {
  readonly skill: Skill;
  readonly aim: CombatPoint | CombatTarget | ShotDirection | undefined;
  /** The last tick the press may still cast on. */
  readonly until: number;
}
