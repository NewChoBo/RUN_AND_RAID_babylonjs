import type { RaidSoundId } from './sound-assets.ts';

/** Approved one-shots in public/assets/raid/audio/recordings, keyed by the in-game sound cue. */
export const raidSoundRecordings: Readonly<Partial<Record<RaidSoundId, string>>> = {};
