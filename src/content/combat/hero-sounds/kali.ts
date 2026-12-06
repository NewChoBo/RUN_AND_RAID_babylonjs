import type { HeroSoundProfile } from './types.ts';
import { heroVoice } from './voice.ts';

export const kaliSounds: HeroSoundProfile = {
  basic: { release: 'kali-basic-swing', hit: 'kali-basic-hit' },
  q: { release: 'kali-q-spin', hit: 'kali-q-hit' },
  w: { release: 'kali-w-prepare', dot: 'kali-w-tick' },
  e: { release: ['kali-e-vanish', { id: 'kali-e-appear', delay: 0.12 }], hit: 'kali-e-hit' },
  r: { release: 'kali-r-dash', hit: 'kali-r-hit' },
  voice: heroVoice('kali'),
};
