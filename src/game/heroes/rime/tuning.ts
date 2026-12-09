import { fromLegacyHealth } from '../../combat/health-units.ts';
export const stats = {
  hp: fromLegacyHealth(98),
  basicAttack: fromLegacyHealth(10),
  power: fromLegacyHealth(10),
  reach: 10.5,
  cooldown: 28,
  radius: 3.7,
} as const;
