import type { HeroSoundProfile } from './types.ts';
import { heroVoice } from './voice.ts';

export const theresaSounds: HeroSoundProfile = {
  basic: { release: 'theresa-basic-swing', hit: 'theresa-basic-hit' },
  q: { release: 'theresa-q-heal' },
  w: { release: 'theresa-w-charge', impact: 'theresa-w-hit', hit: [] },
  e: { release: 'theresa-e-swing', hit: 'theresa-e-launch' },
  r: { release: 'theresa-r-cast', impact: 'theresa-r-apply', hit: [] },
  voice: heroVoice('theresa', 'w'),
};
