// Bump when combat, bot decisions, or the live room protocol change.
export const RAID_RULES_VERSION = 62;
export const RAID_REPLAY_VERSION = RAID_RULES_VERSION;

export function isSupportedRaidReplayVersion(version: unknown): version is number {
  // The command reader translates version 61 movement input into a steering angle.
  return version === RAID_REPLAY_VERSION || version === 61;
}
