import type { HeroSoundProfile } from './types.ts';
import { heroVoice } from './voice.ts';

export const aliceSounds: HeroSoundProfile = {
  basic: { release: 'alice-basic-fire', hit: 'alice-basic-hit' },
  q: { release: 'alice-q-cast', hit: 'alice-q-hit' },
  w: { release: 'alice-w-cast', ally: 'alice-w-heal' },
  e: { release: ['alice-e-cast', { id: 'alice-e-shield', delay: 0.1 }], hit: 'alice-e-hit' },
  r: { release: 'alice-r-form', impact: 'alice-r-pulse', hit: [] },
  voice: heroVoice('alice'),
};
