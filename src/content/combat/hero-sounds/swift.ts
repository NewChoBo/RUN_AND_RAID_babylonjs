import type { HeroSoundProfile } from './types.ts';
import { heroVoice } from './voice.ts';

export const swiftSounds: HeroSoundProfile = {
  basic: { release: 'swift-basic-swing', hit: 'swift-basic-hit' },
  q: { release: 'swift-q-slash', hit: 'swift-q-hit' },
  w: { release: 'swift-w-dash', impact: 'swift-w-thrust', hit: [] },
  e: { release: 'swift-e-throw', hit: 'swift-e-hit' },
  r: { release: 'swift-r-dash', hit: 'swift-r-slash' },
  voice: heroVoice('swift'),
};
