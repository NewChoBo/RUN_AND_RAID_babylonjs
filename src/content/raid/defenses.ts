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

export function raidChampionDamage(
  hero: RaidHero,
  type: RaidAttackEffect['damage'],
  amount: number,
) {
  // Ordinary attacks and other unclassified hits use armor regardless of their visual effect.
  const grade = grades[heroKit(hero)][type === 'magic' ? 1 : 0];
  return Math.round((amount * (100 - reduction[grade])) / 100);
}
