import type { HeroSoundProfile } from './types.ts';
import { heroVoice } from './voice.ts';

/** The stance is read when a cast is first seen. R switches it on its own tick, so the base R is the switch back to the battle stance and the shield R the switch into it. */
export const magnusSounds: HeroSoundProfile = {
  basic: { release: 'magnus-basic-swing', hit: 'magnus-basic-hit' },
  q: { release: 'magnus-q-wave', hit: 'magnus-q-hit' },
  w: { release: 'magnus-w-form', impact: 'magnus-w-pulse', hit: [] },
  e: { release: 'magnus-e-start' },
  r: { release: ['magnus-shield-r-unlock', { id: 'magnus-shield-r-shield', delay: 0.15 }] },
  forms: {
    shield: {
      basic: { release: 'magnus-shield-basic-swing', hit: 'magnus-shield-basic-hit' },
      q: { release: 'magnus-shield-q-start', hit: 'magnus-shield-q-hit' },
      w: { release: ['magnus-shield-w-signal', { id: 'magnus-shield-w-apply', delay: 0.15 }] },
      e: { release: 'magnus-shield-e-heal' },
      r: { release: ['magnus-r-lock', { id: 'magnus-r-shield', delay: 0.15 }] },
    },
  },
  voice: heroVoice('magnus'),
};
