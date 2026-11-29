import { chartStats } from '../../../../content/raid/balance/base-stats.ts';
export const stats = { ...chartStats.hammer, power: 12, radius: 6 } as const;
export const leapImpactRadius = 5;
export const steadfast = { radius: 6, armorPerEnemy: 6 } as const;
