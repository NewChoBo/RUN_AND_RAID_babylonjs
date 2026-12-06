import type { HeroSoundProfile } from './types.ts';
import { heroVoice } from './voice.ts';

export const jadeSounds: HeroSoundProfile = {
  basic: { release: 'jade-basic-fire', hit: 'jade-basic-hit' },
  q: { release: 'jade-q-form' },
  w: { release: 'jade-w-cast', hit: 'jade-w-blast' },
  e: { release: 'jade-e-start', hit: 'jade-e-hit' },
  r: { release: ['jade-r-center', { id: 'jade-r-radial', delay: 0.1 }], hit: 'jade-r-hit' },
  voice: heroVoice('jade'),
};
