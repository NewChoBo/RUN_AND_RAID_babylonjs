import { chartStats } from '#content/combat/hero-stats.ts';
export const stats = { ...chartStats.abyss, power: 10, radius: 4.2 } as const;
export const sacrificeRadius = 2.5;
