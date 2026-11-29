import { RAID_PARAPET_MOVEMENT_VERSION } from './raid-version.ts';

export const RAID_HZ = 30;
export const RAID_PING_VISIBLE_TICKS = 4 * RAID_HZ;
export const RAID_KNOCKOUT_VISIBLE_TICKS = 4 * RAID_HZ;
// Team recovery after a champion knockout. See the footage and balance notes in COMBAT-AUDIT.
export const RAID_KNOCKOUT_RECOVERY = {
  flightSeconds: 1.4,
  killerHpFraction: 0.16,
  assistHpFraction: 0.08,
  assistWindowSeconds: 5,
  wagonDamageBonusPerEnemy: 15,
} as const;
export const RAID_KO_HEAL_TRAVEL = Math.round(RAID_KNOCKOUT_RECOVERY.flightSeconds * RAID_HZ);
export const raidKnockoutHeal = (maxHp: number, assist: boolean) =>
  Math.round(
    maxHp *
      (assist ? RAID_KNOCKOUT_RECOVERY.assistHpFraction : RAID_KNOCKOUT_RECOVERY.killerHpFraction),
  );
export const RAID_ROAD_WIDTH = 18;
export const RAID_PARAPET = {
  centreOffset: 0.42,
  postCapWidth: 1.6,
  runnerClearance: 0.52,
} as const;
const legacyRunLimitX = RAID_ROAD_WIDTH / 2 - 2.4;
// Leave body clearance from the innermost point of the repeating railing.
export const RAID_RUN_LIMIT_X =
  RAID_ROAD_WIDTH / 2 +
  RAID_PARAPET.centreOffset -
  RAID_PARAPET.postCapWidth / 2 -
  RAID_PARAPET.runnerClearance;
export const raidRunLimitX = (rulesVersion: number) =>
  rulesVersion >= RAID_PARAPET_MOVEMENT_VERSION ? RAID_RUN_LIMIT_X : legacyRunLimitX;
export const ROUND_MINUTES = 5;
export const ROUND_TICKS = ROUND_MINUTES * 60 * RAID_HZ;
export const WAGON_HP = 6300;
export const RAID_LOCOMOTION = {
  roadMetresPerSecond: 6,
  runMetresPerSecond: 2.8,
  walkMetresPerSecond: -4.2,
  reverseGroundMetresPerSecond: 1.8,
  steeringDeadZone: 0.08,
  strafeMetresPerSecond: 4.8,
  brakeSeconds: 0.3,
  recoverSeconds: 0.4,
  jumpApexMetres: 3.2,
  leapApexMetres: 2.2,
} as const;
// The original duration of the protection window is unconfirmed.
export const RAID_RESPAWN = {
  firstSeconds: 10,
  incrementSeconds: 5,
  maxSeconds: 35,
  protectionSeconds: 1.5,
} as const;
/** Count this knockout. Each runner starts a fresh progression in the next match. */
export const raidRespawnTicks = (deaths: number) =>
  Math.min(
    RAID_RESPAWN.maxSeconds,
    RAID_RESPAWN.firstSeconds + RAID_RESPAWN.incrementSeconds * Math.max(0, deaths - 1),
  ) * RAID_HZ;
export const RAID_RESPAWN_INVULNERABILITY_TICKS = Math.round(
  RAID_RESPAWN.protectionSeconds * RAID_HZ,
);
export const SKILL_COOLDOWNS = [150, 105, 210, 30] as const;
export const RAID_LEAP_TICKS = 15;
export const RAID_SKILL_RANGE = { field: 15, shot: 16, ward: 8, leap: 10 } as const;
// Fixed chase-frame reference for road rows and runner limits. The body moves around it.
export const WAGON = { x: 0, z: 10 } as const;
export const RAID_TARGETS = ['wagon', 0, 1, 2, 3] as const;
export const distance = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);
