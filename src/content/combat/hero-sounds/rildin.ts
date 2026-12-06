import type { HeroSoundProfile } from './types.ts';
import { heroVoice } from './voice.ts';

/** Q is a four-step combo; the last step adds its own stroke. W hits only when it counters. */
export const rildinSounds: HeroSoundProfile = {
  basic: { release: 'rildin-basic-swing', hit: 'rildin-basic-hit' },
  q: {
    release: 'rildin-q-swing',
    hit: 'rildin-q-hit',
    steps: [{}, {}, {}, { release: ['rildin-q-swing', 'rildin-q-final'] }],
  },
  w: { release: 'rildin-w-ready', hit: 'rildin-w-counter' },
  e: { release: 'rildin-e-dash' },
  r: { release: 'rildin-r-start' },
  voice: heroVoice('rildin'),
};
