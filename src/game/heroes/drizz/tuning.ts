import { fromLegacyHealth } from '../../combat/health-units.ts';
import { chartStats } from '#content/combat/hero-stats.ts';
import { standardContact } from '#content/combat/contact-profile.ts';

export const stats = {
  ...chartStats.drizz,

  power: 0,
  effectPower: fromLegacyHealth(10),
  radius: 4,
} as const;
export const grasp = {
  reach: 14,
  speed: 23,
  angles: [0],
  pierces: false,
  contact: { ...standardContact, halfWidth: 1.5, maxHeight: 2 },
} as const;
