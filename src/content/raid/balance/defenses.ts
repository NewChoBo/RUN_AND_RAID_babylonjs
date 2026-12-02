import { heroKit, type HeroKit, type RaidHero } from '#game/raid/heroes/hero-id.ts';
import { damageAfterDefense, defensePercentWithBonus } from '#game/combat/damage.ts';
import type { CombatAttackEffect } from '../../combat/attack-effects.ts';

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

export function raidDamageSchool(type: CombatAttackEffect['damage']): RaidDamageSchool {
  // Unclassified hits use armor regardless of their visual effect.
  return type === 'magic' ? 'magic' : 'physical';
}

const flatDefense = (school: RaidDamageSchool, modifiers?: RaidDefenseModifiers) =>
  (school === 'physical' ? modifiers?.armor : modifiers?.magicResistance) ?? 0;

export function raidDefensePercent(
  hero: RaidHero,
  type: RaidDamageSchool,
  modifiers?: RaidDefenseModifiers,
) {
  const percent = reduction[grades[heroKit(hero)][type === 'magic' ? 1 : 0]];
  return defensePercentWithBonus(percent, flatDefense(type, modifiers));
}

export interface RaidDefenseModifiers {
  readonly armor?: number;
  readonly magicResistance?: number;
  readonly magicPenetrationPercent?: number;
  readonly armorPenetrationPercent?: number;
}

export function raidChampionDamage(
  hero: RaidHero,
  type: CombatAttackEffect['damage'],
  amount: number,
  defender?: RaidDefenseModifiers,
  attacker?: RaidDefenseModifiers,
) {
  const school = raidDamageSchool(type);
  const percent = raidDefensePercent(hero, school);
  const bonus = flatDefense(school, defender);
  const penetration =
    (school === 'magic' ? attacker?.magicPenetrationPercent : attacker?.armorPenetrationPercent) ??
    0;
  return damageAfterDefense(amount, percent, bonus, penetration);
}
