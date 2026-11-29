import { heroKit, type HeroKit, type RaidHero } from '../../game/raid/heroes/hero-id.ts';
import type { RaidAttackEffect } from './attack-effects.ts';

// The GM chart (3424) gives grades. These PvP reduction percentages are remake tuning.
const reduction = { 2: 28, 3: 34, 4: 39, 5: 42 } as const;
type Grade = keyof typeof reduction;
const grades = {
  hammer: [5, 3],
  longshot: [3, 2],
  flare: [3, 2],
  alice: [3, 2],
  hof: [3, 2],
  kali: [3, 2],
  kaiken: [3, 3],
  abyss: [3, 2],
  froze: [3, 5],
  magnus: [5, 5],
  swift: [4, 3],
  rildin: [4, 3],
  jade: [3, 2],
  theresa: [4, 5],
  drizz: [4, 4],
  vallet: [3, 3],
  // No published chart for Freesia or the practice kits. Use comparable roles.
  freesia: [3, 2],
  rend: [3, 3],
  bastion: [5, 5],
  rime: [3, 2],
} as const satisfies Record<HeroKit, readonly [physical: Grade, magic: Grade]>;

export type RaidDamageSchool = 'physical' | 'magic';

export function raidDamageSchool(type: RaidAttackEffect['damage']): RaidDamageSchool {
  // Unclassified hits use armor regardless of their visual effect.
  return type === 'magic' ? 'magic' : 'physical';
}

export function raidDefensePercent(hero: RaidHero, type: RaidDamageSchool) {
  return reduction[grades[heroKit(hero)][type === 'magic' ? 1 : 0]];
}

export interface RaidDefenseModifiers {
  readonly armor?: number;
  readonly magicResistance?: number;
  readonly magicPenetrationPercent?: number;
}

export function raidChampionDamage(
  hero: RaidHero,
  type: RaidAttackEffect['damage'],
  amount: number,
  defender?: RaidDefenseModifiers,
  attacker?: RaidDefenseModifiers,
) {
  const school = raidDamageSchool(type);
  const percent = raidDefensePercent(hero, school);
  const bonus = (school === 'physical' ? defender?.armor : defender?.magicResistance) ?? 0;
  const penetration = school === 'magic' ? (attacker?.magicPenetrationPercent ?? 0) : 0;
  if (!bonus && !penetration) return Math.round((amount * (100 - percent)) / 100);
  // Remake conversion: invert the base reduction, add flat points, then apply percent penetration.
  const baseRating = (100 * percent) / (100 - percent);
  const effectiveRating = (baseRating + bonus) * (1 - penetration / 100);
  return Math.round((100 * amount) / (100 + effectiveRating));
}
