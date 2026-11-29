// The room and replay both re-simulate inputs. Bump when combat or bot decisions change.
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
export const RAID_RULES_VERSION = RAID_PARAPET_MOVEMENT_VERSION;
export const RAID_REPLAY_VERSION = RAID_RULES_VERSION;

const supportedRaidReplayVersions: ReadonlySet<number> = new Set([
  39,
  40,
  41,
  42,
  43,
  44,
  RAID_CAST_TIMING_VERSION,
  RAID_Q_RELEASE_VERSION,
  RAID_LOADOUT_VERSION,
  RAID_PASSIVES_VERSION,
  RAID_STEERING_CAST_VERSION,
  RAID_REVERSE_MOVEMENT_VERSION,
  RAID_WALK_FORWARD_VERSION,
  RAID_LANDING_IMPACT_VERSION,
  RAID_ADVANCING_LIGHTNING_VERSION,
  RAID_BOSS_PATTERN_VERSION,
  RAID_RILDIN_BACKSTEP_VERSION,
  RAID_REFLECTING_LIGHTNING_VERSION,
  RAID_REPLAY_VERSION,
]);

export function isSupportedRaidReplayVersion(version: unknown): version is number {
  return typeof version === 'number' && supportedRaidReplayVersions.has(version);
}
