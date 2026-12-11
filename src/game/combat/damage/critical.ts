import type { CombatTarget } from '../combat-state.ts';

/** What a critical hit multiplies the attack by, before defense. */
export const criticalMultiplier = 2;

/**
 * A repeatable roll in [0, 1) for one attack: the same tick, attacker, target and order of the
 * attacker's hits in that tick always give the same number, so a replay and every peer crit
 * together without carrying random state.
 */
export function criticalRoll(tick: number, attacker: number, target: CombatTarget, order: number) {
  let h = Math.imul(tick + 1, 0x9e3779b1) ^ Math.imul(attacker + 1, 0x85ebca6b);
  h ^= Math.imul(order + 1, 0xc2b2ae35);
  const key = String(target);
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x27d4eb2f);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 0x1_0000_0000;
}

/** Whether a roll lands as a critical hit at `chancePercent`. */
export const isCritical = (roll: number, chancePercent: number) =>
  chancePercent > 0 && roll * 100 < chancePercent;
