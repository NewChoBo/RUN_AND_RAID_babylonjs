// Bump when combat, bot decisions, or the live room protocol change.
export const RAID_RULES_VERSION = 67;
export const LONGSHOT_TARGETED_SHOT_VERSION = 66;
export const RAID_REPLAY_VERSION = RAID_RULES_VERSION;

// The command reader translates version 61 movement input into a steering angle.
const supportedRaidReplayVersions: ReadonlySet<number> = new Set([
  61,
  62,
  63,
  64,
  65,
  66,
  RAID_REPLAY_VERSION,
]);

export function isSupportedRaidReplayVersion(version: unknown): version is number {
  return typeof version === 'number' && supportedRaidReplayVersions.has(version);
}
