import type { HeroSoundProfile } from './types.ts';
import { heroVoice } from './voice.ts';

/** R warns on the ground at cast and bursts when the field strikes; its flames linger after. */
export const flareSounds: HeroSoundProfile = {
  basic: { release: 'flare-basic-fire', hit: 'flare-basic-hit' },
  q: { cast: 'flare-q-charge', release: 'flare-q-fire', impact: 'flare-q-explode', hit: [] },
  w: { release: ['flare-w-blast', { id: 'flare-w-spread', delay: 0.15 }], hit: [] },
  e: { release: 'flare-e-ignite', dot: 'flare-e-burn' },
  r: {
    cast: 'flare-r-warning',
    impact: ['flare-r-pillar', { id: 'flare-r-linger', delay: 0.4 }],
    hit: [],
  },
  voice: heroVoice('flare'),
};
