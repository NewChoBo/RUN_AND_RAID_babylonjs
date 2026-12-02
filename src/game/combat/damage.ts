export type DamageSchool = 'physical' | 'magic';
export interface DefenseModifiers {
  readonly armor?: number;
  readonly magicResistance?: number;
  readonly magicPenetrationPercent?: number;
  readonly armorPenetrationPercent?: number;
}

const ratingFromPercent = (percent: number) => (100 * percent) / (100 - percent);

export function defensePercentWithBonus(basePercent: number, bonus: number) {
  if (!bonus) return basePercent;
  const rating = ratingFromPercent(basePercent) + bonus;
  return (100 * rating) / (rating + 100);
}

export function damageAfterDefense(
  amount: number,
  basePercent: number,
  bonus: number,
  penetrationPercent: number,
) {
  if (!bonus && !penetrationPercent) return Math.round((amount * (100 - basePercent)) / 100);
  const rating = (ratingFromPercent(basePercent) + bonus) * (1 - penetrationPercent / 100);
  return Math.round((100 * amount) / (100 + rating));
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
