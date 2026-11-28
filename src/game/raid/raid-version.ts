// The room and replay both re-simulate inputs. Bump when combat or bot decisions change.
export const RAID_RULES_VERSION = 41;
export const RAID_REPLAY_VERSION = RAID_RULES_VERSION;

export function isSupportedRaidReplayVersion(version: unknown) {
  return version === 39 || version === 40 || version === RAID_REPLAY_VERSION;
}
