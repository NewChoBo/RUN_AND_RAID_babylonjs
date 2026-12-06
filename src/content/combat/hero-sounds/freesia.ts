import type { HeroSoundProfile } from './types.ts';
import { heroVoice } from './voice.ts';

export const freesiaSounds: HeroSoundProfile = {
  basic: { release: 'freesia-basic-fire', hit: 'freesia-basic-hit' },
  q: {
    release: ['freesia-q-throw', { id: 'freesia-q-cloud', delay: 0.3 }],
    repeat: 'freesia-q-pulse',
  },
  w: { release: 'freesia-w-gust', hit: 'freesia-w-blind', ally: 'freesia-w-shield' },
  e: {
    release: ['freesia-e-vanish', { id: 'freesia-e-decoy', delay: 0.1 }],
    impact: 'freesia-e-pop',
  },
  r: { release: 'freesia-r-place', impact: 'freesia-r-trigger', hit: 'freesia-r-bind' },
  voice: heroVoice('freesia'),
};
