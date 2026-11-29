// The room and replay both re-simulate inputs. Bump when combat or bot decisions change.
export const RAID_CAST_TIMING_VERSION = 45;
export const RAID_Q_RELEASE_VERSION = 46;
export const RAID_LOADOUT_VERSION = 47;
export const RAID_PASSIVES_VERSION = 48;
export const RAID_STEERING_CAST_VERSION = 49;
export const RAID_REVERSE_MOVEMENT_VERSION = 50;
export const RAID_WALK_FORWARD_VERSION = 51;
export const RAID_LANDING_IMPACT_VERSION = 52;
export const RAID_RULES_VERSION = RAID_LANDING_IMPACT_VERSION;
export const RAID_REPLAY_VERSION = RAID_RULES_VERSION;

export function isSupportedRaidReplayVersion(version: unknown): version is number {
  return (
    version === 39 ||
    version === 40 ||
    version === 41 ||
    version === 42 ||
    version === 43 ||
    version === 44 ||
    version === RAID_CAST_TIMING_VERSION ||
    version === RAID_Q_RELEASE_VERSION ||
    version === RAID_LOADOUT_VERSION ||
    version === RAID_PASSIVES_VERSION ||
    version === RAID_STEERING_CAST_VERSION ||
    version === RAID_REVERSE_MOVEMENT_VERSION ||
    version === RAID_WALK_FORWARD_VERSION ||
    version === RAID_REPLAY_VERSION
  );
}
