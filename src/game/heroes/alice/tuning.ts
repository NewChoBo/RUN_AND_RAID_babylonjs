import { chartStats } from '#content/combat/hero-stats.ts';
export const stats = { ...chartStats.alice, power: 10, radius: 6 } as const;
export const orbDurationSeconds = 5;
