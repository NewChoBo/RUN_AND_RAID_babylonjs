import type { HeroSoundProfile } from './types.ts';
import { heroVoice } from './voice.ts';

/** Turrets fire through sound cues; R is heard as one blast per hit. */
export const hofSounds: HeroSoundProfile = {
  basic: { release: 'hof-basic-fire', hit: 'hof-basic-hit' },
  q: { release: 'hof-q-deploy', hit: 'hof-q-hit' },
  w: { release: 'hof-w-deploy', hit: 'hof-w-hit' },
  e: { release: 'hof-e-deploy', hit: [] },
  r: { release: 'hof-r-signal', hit: 'hof-r-blast' },
  cues: { shot: 'hof-q-fire', ice: 'hof-w-fire', spark: 'hof-e-zap' },
  voice: heroVoice('hof'),
};
