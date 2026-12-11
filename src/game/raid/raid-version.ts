// Bump when combat, bot decisions, or the live room protocol change.
export const RAID_RULES_VERSION = 116;
export const RAID_REPLAY_VERSION = RAID_RULES_VERSION;

export function isSupportedRaidReplayVersion(version: unknown): version is number {
  return version === RAID_REPLAY_VERSION;
}
