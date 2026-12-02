import { chartStats } from '#content/raid/balance/base-stats.ts';
export const stats = { ...chartStats.jade, power: 10, radius: 3.4 } as const;
export const lightningAffinity = { magicResistance: 12.5, magicPenetrationPercent: 10 } as const;
export const dischargeRadius = 6;
export const ultimateReach = 8;
