import type { HeroSoundProfile } from './types.ts';
import { heroVoice } from './voice.ts';

/** R records the fist and then the chase that begins when it lands. */
export const drizzSounds: HeroSoundProfile = {
  basic: { release: 'drizz-basic-swing', hit: 'drizz-basic-hit' },
  q: { release: 'drizz-q-fire', hit: ['drizz-q-hit', { id: 'drizz-q-return', delay: 0.25 }] },
  w: { release: 'drizz-w-swing', hit: 'drizz-w-launch' },
  e: {
    release: [
      'drizz-e-drop',
      { id: 'drizz-e-slam', delay: 0.08 },
      { id: 'drizz-e-wave', delay: 0.2 },
    ],
    hit: [],
  },
  r: {
    release: 'drizz-r-fire',
    follow: ['drizz-r-hit', { id: 'drizz-r-dash', delay: 0.05 }],
    hit: 'drizz-r-impact',
  },
  voice: heroVoice('drizz', 'e'),
};
