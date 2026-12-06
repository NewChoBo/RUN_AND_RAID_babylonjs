import type { HeroSoundProfile } from './types.ts';
import { heroVoice } from './voice.ts';

/** E is heard as the leap, each air shot (its sound cue) and the arrows landing. */
export const longshotSounds: HeroSoundProfile = {
  basic: { release: 'longshot-basic-fire', hit: 'longshot-basic-hit' },
  q: { release: 'longshot-q-fire', hit: 'longshot-q-hit' },
  w: { release: 'longshot-w-fire', pulse: 'longshot-w-rain' },
  e: { release: 'longshot-e-leap', impact: 'longshot-e-arrows', hit: [] },
  r: { cast: 'longshot-r-charge', release: 'longshot-r-fire', hit: 'longshot-r-hit' },
  cues: { bow: 'longshot-e-shot' },
  voice: heroVoice('longshot'),
};
