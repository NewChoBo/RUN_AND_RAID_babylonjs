import type { HeroSoundProfile } from './types.ts';
import { heroVoice } from './voice.ts';

/** E records the dash and then the spin at arrival; R strikes as a run of area events. */
export const kaikenSounds: HeroSoundProfile = {
  basic: { release: 'kaiken-basic-swing', hit: 'kaiken-basic-hit' },
  q: { release: 'kaiken-q-fire', hit: 'kaiken-q-hit' },
  w: { release: 'kaiken-w-fire', hit: 'kaiken-w-hit' },
  e: { release: 'kaiken-e-dash', follow: 'kaiken-e-spin', hit: 'kaiken-e-hit' },
  r: { release: 'kaiken-r-start', impact: 'kaiken-r-slashes', hit: [] },
  voice: heroVoice('kaiken'),
};
