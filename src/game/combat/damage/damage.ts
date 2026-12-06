import type { CombatStatChanges } from '../stat-effects.ts';

export type DamageSchool = 'physical' | 'magic';
/** The numbers of a combatant that mitigation reads. See docs/architecture/DAMAGE.md. */
export type DefenseModifiers = Pick<
  CombatStatChanges,
  | 'armor'
  | 'magicResistance'
  | 'armorPenetrationPercent'
  | 'magicPenetrationPercent'
  | 'armorPenetration'
  | 'magicPenetration'
>;

const ratingFromPercent = (percent: number) => (100 * percent) / (100 - percent);

/**
 * The share of a hit that gets through `rating` defense points. Positive defense gives
 * 100 / (100 + rating): 100 points halve a hit. Negative defense raises the hit by the mirror of
 * that curve, 2 − 100 / (100 − rating), so no amount of defense break more than doubles it.
 */
export function damageMultiplier(rating: number) {
  return rating >= 0 ? 100 / (100 + rating) : 2 - 100 / (100 - rating);
}

/** The defense points left once penetration has worked: percent first, then flat points. */
export function defenseAfterPenetration(
  rating: number,
  penetrationPercent: number,
  flatPenetration = 0,
) {
  // Penetration ignores defense; it never turns a broken defense into more damage.
  if (rating <= 0) return rating;
  return Math.max(0, rating * (1 - Math.min(100, penetrationPercent) / 100) - flatPenetration);
}

/** A base reduction in percent, with `bonus` defense points added, as a reduction in percent. */
export function defensePercentWithBonus(basePercent: number, bonus: number) {
  if (!bonus) return basePercent;
  return 100 * (1 - damageMultiplier(ratingFromPercent(basePercent) + bonus));
}

/**
 * A hit after the defender's defense. `basePercent` is the defender's grade as a reduction,
 * `bonus` the defense points its passives, gear and effects add or break, and the penetration the
 * attacker's. Rounded to whole points.
 */
export function damageAfterDefense(
  amount: number,
  basePercent: number,
  bonus: number,
  penetrationPercent: number,
  flatPenetration = 0,
) {
  if (!bonus && !penetrationPercent && !flatPenetration)
    return Math.round((amount * (100 - basePercent)) / 100);
  const rating = defenseAfterPenetration(
    ratingFromPercent(basePercent) + bonus,
    penetrationPercent,
    flatPenetration,
  );
  // Written as a division for positive defense so it rounds exactly as it always has.
  return Math.round(
    rating >= 0 ? (100 * amount) / (100 + rating) : amount * damageMultiplier(rating),
  );
}

/**
 * A hit scaled by a percentage, such as damage dealt or taken. Unchanged and unrounded at zero,
 * never below zero.
 */
export function scaledDamage(amount: number, percent: number) {
  if (!percent) return amount;
  return Math.round(amount * Math.max(0, 1 + percent / 100));
}

export interface DamageTarget {
  hp: number;
  barrier: { amount: number } | null;
}

/** Apply already-mitigated damage. Keep excess damage available for hit reporting. */
export function applyDamage(target: DamageTarget, amount: number, bypassBarrier = false) {
  let absorbed = 0;
  if (!bypassBarrier && target.barrier) {
    absorbed = Math.min(amount, target.barrier.amount);
    target.barrier.amount -= absorbed;
    if (!target.barrier.amount) target.barrier = null;
  }
  const remaining = amount - absorbed;
  const hpLost = Math.min(target.hp, remaining);
  target.hp -= hpLost;
  return { hpLost, absorbed, remaining };
}
