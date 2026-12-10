import { fromLegacyHealth } from '../../combat/health-units.ts';
import { chartStats } from '#content/combat/hero-stats.ts';
import { authoredCombatHz } from '../../session/tick-time.ts';

export const stats = {
  ...chartStats.kali,
  power: 0,
  effectPower: fromLegacyHealth(9),
  radius: 3,
} as const;
export const shadow = {
  comboLimit: 3,
  comboLifetime: 5 * authoredCombatHz,
  comboDamage: 40,
  // How long the armed basic attack waits for its hit before the poison is lost.
  poisonArmedSeconds: 2.5,
  poisonCount: 3,
  poisonInterval: authoredCombatHz,
  stepRange: 13,
  bladeRange: 7,
  bladeHalfWidth: 1.05,
  bladeTravelTicks: 12,
  bladeInterval: 3 * authoredCombatHz,
  bladeCasts: 3,
} as const;
