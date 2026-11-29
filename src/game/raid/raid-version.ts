// The room and replay both re-simulate inputs. Bump when combat or bot decisions change.
export const RAID_CAST_TIMING_VERSION = 45;
export const RAID_Q_RELEASE_VERSION = 46;
export const RAID_RULES_VERSION = RAID_Q_RELEASE_VERSION;
export const RAID_REPLAY_VERSION = RAID_RULES_VERSION;

export function isSupportedRaidReplayVersion(version: unknown) {
  return (
    version === 39 ||
    version === 40 ||
    version === 41 ||
    version === 42 ||
    version === 43 ||
    version === 44 ||
    version === RAID_CAST_TIMING_VERSION ||
    version === RAID_REPLAY_VERSION
  );
}
