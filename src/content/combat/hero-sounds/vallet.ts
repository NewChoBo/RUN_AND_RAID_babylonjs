import type { HeroSoundProfile } from './types.ts';
import { heroVoice } from './voice.ts';

/** W records the recoil and the shot together; E records the escape and then the landing. R bleeds as repeated hits. */
export const valletSounds: HeroSoundProfile = {
  basic: { release: 'vallet-basic-fire', hit: 'vallet-basic-hit' },
  q: { release: ['vallet-q-fire', { id: 'vallet-q-flight', delay: 0.05 }], hit: 'vallet-q-impact' },
  w: { release: 'vallet-w-fire', follow: 'vallet-w-recoil', hit: 'vallet-w-hit' },
  e: {
    release: 'vallet-e-escape',
    follow: ['vallet-e-land', { id: 'vallet-e-crack', delay: 0.05 }],
    hit: [],
  },
  r: {
    cast: 'vallet-r-aim',
    release: 'vallet-r-fire',
    hit: 'vallet-r-hit',
    repeat: 'vallet-r-bleed',
  },
  voice: heroVoice('vallet'),
};
