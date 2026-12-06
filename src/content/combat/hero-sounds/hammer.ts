import type { HeroSoundProfile } from './types.ts';
import { heroVoice } from './voice.ts';

/** W records only its landing, so the jump is heard from the leap itself. Q and R strike on release. */
export const hammerSounds: HeroSoundProfile = {
  basic: { release: 'hammer-basic-swing', hit: 'hammer-basic-hit' },
  q: { cast: 'hammer-q-swing', release: 'hammer-q-impact', hit: [] },
  w: { leap: 'hammer-w-leap', release: 'hammer-w-land', hit: [] },
  e: { cast: 'hammer-e-start', hit: 'hammer-e-hit' },
  r: { cast: 'hammer-r-charge', release: 'hammer-r-throw', impact: 'hammer-r-impact', hit: [] },
  voice: heroVoice('hammer', 'q'),
};
