import { fromLegacyHealth } from '#game/combat/health-units.ts';
export const RAID_TUTORIAL_MATCH = {
  roster: ['hammer', 'theresa', 'kaiken', 'longshot'],
  opponentSlot: 2,
  opponentStats: {
    hp: fromLegacyHealth(68),
    effectPower: fromLegacyHealth(4),
    basicAttack: fromLegacyHealth(5),
    cooldown: 45,
  },
  steerDistanceMetres: 1.2,
  walkingGapMetres: 4,
  jumpDistanceMetres: 3.6,
  opponentSideOffsetMetres: 0.8,
  opponentSteerDistanceMetres: 1.5,
} as const;
