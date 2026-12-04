import { combatJumpApexMetres, combatLeapApexMetres } from '../combat/combatant-height.ts';
import { leapTravelTicks } from '../combat/air-timing.ts';
import { steeringDeadZone } from '../combat/movement-input.ts';

export const RAID_HZ = 30;
export function isSupportedRaidTickRate(tickRate: unknown): tickRate is number {
  return tickRate === RAID_HZ;
}
export { authoredTicksAtRate as raidTicksAtRate } from '../session/tick-time.ts';
export const RAID_PING_VISIBLE_TICKS = 4 * RAID_HZ;
export const raidKnockoutVisibleTicks = (tickRate: number) => 4 * tickRate;
export const RAID_KNOCKOUT_VISIBLE_TICKS = raidKnockoutVisibleTicks(RAID_HZ);
// Team recovery after a champion knockout. See the footage and balance notes in COMBAT-AUDIT.
export const RAID_KNOCKOUT_RECOVERY = {
  flightSeconds: 1.4,
  killerHpFraction: 0.16,
  assistHpFraction: 0.08,
  assistWindowSeconds: 5,
  wagonDamageBonusPerEnemy: 15,
} as const;
export const raidRecoveryFlightTicks = (tickRate: number) =>
  Math.round(RAID_KNOCKOUT_RECOVERY.flightSeconds * tickRate);
export const RAID_KO_HEAL_TRAVEL = raidRecoveryFlightTicks(RAID_HZ);
export const raidKnockoutHeal = (maxHp: number, assist: boolean) =>
  Math.round(
    maxHp *
      (assist ? RAID_KNOCKOUT_RECOVERY.assistHpFraction : RAID_KNOCKOUT_RECOVERY.killerHpFraction),
  );
export const RAID_ROAD_WIDTH = 16;
export const RAID_PARAPET = {
  centreOffset: 0.42,
  postCapWidth: 1.6,
  runnerClearance: 0.52,
} as const;
// Leave body clearance from the innermost point of the repeating railing.
export const RAID_RUN_LIMIT_X =
  RAID_ROAD_WIDTH / 2 +
  RAID_PARAPET.centreOffset -
  RAID_PARAPET.postCapWidth / 2 -
  RAID_PARAPET.runnerClearance;
export const ROUND_MINUTES = 5;
export const raidRoundTicks = (tickRate: number) => ROUND_MINUTES * 60 * tickRate;
export const ROUND_TICKS = raidRoundTicks(RAID_HZ);
export const WAGON_HP = 6300;
export const RAID_LOCOMOTION = {
  roadMetresPerSecond: 6,
  runMetresPerSecond: 2.8,
  walkMetresPerSecond: -4.2,
  steeringDeadZone,
  strafeMetresPerSecond: 4.8,
  brakeSeconds: 0.3,
  recoverSeconds: 0.4,
  jumpApexMetres: combatJumpApexMetres,
  leapApexMetres: combatLeapApexMetres,
} as const;
// The original duration of the protection window is unconfirmed.
export const RAID_RESPAWN = {
  firstSeconds: 10,
  incrementSeconds: 5,
  maxSeconds: 35,
  protectionSeconds: 1.5,
} as const;
/** Count this knockout. Each runner starts a fresh progression in the next match. */
export const raidRespawnTicks = (deaths: number, tickRate = RAID_HZ) =>
  Math.min(
    RAID_RESPAWN.maxSeconds,
    RAID_RESPAWN.firstSeconds + RAID_RESPAWN.incrementSeconds * Math.max(0, deaths - 1),
  ) * tickRate;
export const raidRespawnProtectionTicks = (tickRate: number) =>
  Math.round(RAID_RESPAWN.protectionSeconds * tickRate);
export const RAID_RESPAWN_INVULNERABILITY_TICKS = raidRespawnProtectionTicks(RAID_HZ);
export { defaultSkillCooldowns as SKILL_COOLDOWNS } from '../combat/skill-cooldowns.ts';
export const RAID_LEAP_TICKS = leapTravelTicks(RAID_HZ);
// Fixed chase-frame reference for road rows and runner limits. The body moves around it.
export const WAGON = { x: 0, z: 10 } as const;
export const RAID_TARGETS = ['wagon', 0, 1, 2, 3] as const;
export { planarDistance as distance } from '../../shared/math.ts';
