import type { HeroSoundProfile } from './types.ts';
import { heroVoice } from './voice.ts';

/** W blinks in one record, so leaving and arriving are one sound with a tail. */
export const frozeSounds: HeroSoundProfile = {
  basic: { release: 'froze-basic-fire', hit: 'froze-basic-hit' },
  q: { release: 'froze-q-fire', hit: 'froze-q-hit' },
  w: { release: ['froze-w-depart', { id: 'froze-w-arrive', delay: 0.1 }] },
  e: { release: 'froze-e-form', hit: 'froze-e-hit' },
  r: {
    cast: 'froze-r-spread',
    release: ['froze-r-freeze', { id: 'froze-r-linger', delay: 0.5 }],
    hit: [],
  },
  voice: heroVoice('froze'),
};
