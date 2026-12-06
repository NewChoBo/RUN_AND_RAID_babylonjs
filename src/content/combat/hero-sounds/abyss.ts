import type { HeroSoundProfile } from './types.ts';
import { heroVoice } from './voice.ts';

export const abyssSounds: HeroSoundProfile = {
  basic: { release: 'abyss-basic-fire', hit: 'abyss-basic-hit' },
  q: { release: 'abyss-q-fire', hit: 'abyss-q-hit' },
  w: { release: 'abyss-w-warning', pulse: 'abyss-w-pull' },
  e: { release: 'abyss-e-shift', impact: 'abyss-e-hit', hit: [] },
  r: { release: 'abyss-r-form', hit: 'abyss-r-hit', end: 'abyss-r-fade' },
  voice: heroVoice('abyss'),
};
