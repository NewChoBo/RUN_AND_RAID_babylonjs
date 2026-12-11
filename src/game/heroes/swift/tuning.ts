import { fromLegacyHealth } from '../../combat/health-units.ts';
import { chartStats } from '#content/combat/hero-stats.ts';
import { standardContact } from '#content/combat/contact-profile.ts';

export const stats = {
  ...chartStats.swift,
  power: 0,
  effectPower: fromLegacyHealth(8),
  radius: 2.6,
} as const;
// Vengeance: critical chance in percent for every tenth of health lost.
export const vengeancePerTenth = 4;
export const lungeTicks = 6;
// skill3start's throwing hand swings forward between source frames 7 and 8 at 30 fps.
export const daggerReleaseTicks = 8;
export const daggerSpeed = 30;
export const crossSlash = {
  reach: 15,
  speed: 18,
  angles: [0],
  pierces: true,
  contact: { ...standardContact, halfWidth: 3 },
} as const;
