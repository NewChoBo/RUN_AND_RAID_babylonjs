import { RAID_HZ } from '../../../game/raid/raid-rules.ts';

export const RAID_TUTORIAL_DUEL = {
  opponent: 'kaiken',
  opponentSlot: 1,
  opponentStats: { hp: 68, power: 4, basicAttack: 5, cooldown: 45 },
  firstShotTick: Math.round(0.8 * RAID_HZ),
  shotIntervalTicks: 6 * RAID_HZ,
  jumpDistanceMetres: 3.6,
  resultDelayTicks: Math.round(0.75 * RAID_HZ),
} as const;
