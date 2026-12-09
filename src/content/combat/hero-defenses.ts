import { heroKit, type HeroKit, type HeroId } from '#game/heroes/hero-id.ts';
import {
  damageAfterDefense,
  defensePercentWithBonus,
  type DamageSchool,
  type DefenseModifiers,
} from '#game/combat/damage/damage.ts';
import type { CombatAttackEffect } from './attack-effects.ts';

// The GM chart (3424) gives grades. These PvP reduction percentages are remake tuning.
export const defenseGradeReduction = { 2: 28, 3: 34, 4: 39, 5: 42 } as const;
export type DefenseGrade = keyof typeof defenseGradeReduction;
export const DEFENSE_GRADES = [2, 3, 4, 5] as const satisfies readonly DefenseGrade[];
const reduction = defenseGradeReduction;
type Grade = DefenseGrade;
const unpublishedDefenseKits = new Set<HeroKit>(['freesia', 'rend', 'bastion', 'rime']);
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

export function heroDefenseGrades(hero: HeroId) {
  const kit = heroKit(hero);
  const [physical, magic] = grades[kit];
  return { physical, magic, published: !unpublishedDefenseKits.has(kit) };
}

export function damageSchool(type: CombatAttackEffect['damage']): DamageSchool {
  // Unclassified hits use armor regardless of their visual effect.
  return type === 'magic' ? 'magic' : 'physical';
}

const flatDefense = (school: DamageSchool, modifiers?: DefenseModifiers) =>
  (school === 'physical' ? modifiers?.armor : modifiers?.magicResistance) ?? 0;

export function heroDefensePercent(hero: HeroId, type: DamageSchool, modifiers?: DefenseModifiers) {
  const percent = reduction[grades[heroKit(hero)][type === 'magic' ? 1 : 0]];
  return defensePercentWithBonus(percent, flatDefense(type, modifiers));
}

export function championDamage(
  hero: HeroId,
  type: CombatAttackEffect['damage'],
  amount: number,
  defender?: DefenseModifiers,
  attacker?: DefenseModifiers,
) {
  const school = damageSchool(type);
  const percent = heroDefensePercent(hero, school);
  const bonus = flatDefense(school, defender);
  const magic = school === 'magic';
  const penetration =
    (magic ? attacker?.magicPenetrationPercent : attacker?.armorPenetrationPercent) ?? 0;
  const flatPenetration = (magic ? attacker?.magicPenetration : attacker?.armorPenetration) ?? 0;
  return damageAfterDefense(amount, percent, bonus, penetration, flatPenetration);
}
