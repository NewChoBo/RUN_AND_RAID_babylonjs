import { fromLegacyHealth } from '../../combat/health-units.ts';
export const stats = {
  hp: fromLegacyHealth(150),
  basicAttack: fromLegacyHealth(10),
  power: fromLegacyHealth(10),
  reach: 3.8,
  cooldown: 29,
  radius: 3.8,
} as const;
