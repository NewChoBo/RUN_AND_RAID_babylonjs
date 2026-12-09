import { fromLegacyHealth } from '../../combat/health-units.ts';
export const stats = {
  hp: fromLegacyHealth(118),
  basicAttack: fromLegacyHealth(11),
  power: fromLegacyHealth(11),
  reach: 3.6,
  cooldown: 24,
  radius: 4.1,
} as const;
