import adopted from './sound-takes.json' with { type: 'json' };

/** One adopted take of a generated sound, played from `offset` for `duration` seconds at `gain`. */
export interface SoundTake {
  readonly file: string;
  readonly take: string;
  readonly offset: number;
  readonly duration: number;
  readonly gain: number;
  readonly adopted: string;
}

/**
 * The takes adopted for each generated sound (tools/audio/elevenlabs.mjs), in
 * public/assets/raid/audio/recordings/. A sound with several plays one of them at random.
 */
export const soundTakes: Readonly<Partial<Record<string, readonly SoundTake[]>>> = adopted;
