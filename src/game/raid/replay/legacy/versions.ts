import { RAID_RULES_VERSION } from '../../raid-version.ts';

export const RAID_CAST_TIMING_VERSION = 45;
export const RAID_Q_RELEASE_VERSION = 46;
export const RAID_LOADOUT_VERSION = 47;
export const RAID_PASSIVES_VERSION = 48;
export const RAID_STEERING_CAST_VERSION = 49;
export const RAID_REVERSE_MOVEMENT_VERSION = 50;
export const RAID_WALK_FORWARD_VERSION = 51;
export const RAID_LANDING_IMPACT_VERSION = 52;
export const RAID_ADVANCING_LIGHTNING_VERSION = 53;
export const RAID_BOSS_PATTERN_VERSION = 54;
export const RAID_RILDIN_BACKSTEP_VERSION = 55;
export const RAID_REFLECTING_LIGHTNING_VERSION = 56;
export const RAID_PARAPET_MOVEMENT_VERSION = 57;
export const RAID_LONGSHOT_AIR_STEERING_VERSION = 58;
export const RAID_LONGSHOT_ROLLING_SHOT_HEIGHT_VERSION = 59;
export const RAID_HOF_TURRET_LIFETIME_VERSION = 60;

// The bundled simulator preserves every released ruleset from 39 through 60.
export function isSupportedRaidReplayVersion(version: unknown): version is number {
  return (
    version === RAID_RULES_VERSION ||
    (typeof version === 'number' &&
      Number.isInteger(version) &&
      version >= 39 &&
      version <= RAID_HOF_TURRET_LIFETIME_VERSION)
  );
}
