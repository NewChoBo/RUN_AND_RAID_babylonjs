import { fromLegacyHealth } from '#game/combat/health-units.ts';
import type { RageLoadout } from '#game/combat/combat-loadout.ts';
import { heroLoadoutFields } from './hero-loadout-fields.ts';
import { heroKit, type HeroKit, type HeroId } from '#game/heroes/hero-id.ts';

// HP lost per full meter in the remake. The original guides do not publish these thresholds.
const damageToFull = {
  hammer: 200,
  longshot: 160,
  flare: 150,
  alice: 170,
  hof: 175,
  kali: 160,
  kaiken: 170,
  abyss: 150,
  froze: 175,
  magnus: null,
  swift: 200,
  rildin: 230,
  jade: 160,
  theresa: 215,
  drizz: 210,
  vallet: 170,
  freesia: 145,
  rend: 170,
  bastion: 215,
  rime: 145,
} satisfies Record<HeroKit, number | null>;

export function rageDamageToFull(hero: HeroId) {
  const threshold = damageToFull[heroKit(hero)];
  return threshold === null ? null : fromLegacyHealth(threshold);
}

export function rageGain(hero: HeroId, damage: number, loadout?: RageLoadout) {
  const threshold = rageDamageToFull(hero);
  if (threshold === null || damage <= 0) return 0;
  const bonus = heroLoadoutFields[hero]?.rageBonus;
  const percent = bonus && loadout?.[bonus.field] ? 100 + bonus.percent : 100;
  return (damage * percent) / threshold;
}
