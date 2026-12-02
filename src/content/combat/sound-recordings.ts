import type { CombatSoundId } from './sound-assets.ts';

/** Approved one-shots in public/assets/raid/audio/recordings, keyed by the in-game sound cue. */
export const combatSoundRecordings: Readonly<Partial<Record<CombatSoundId, string>>> = {};
