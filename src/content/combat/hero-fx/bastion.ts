import { shieldGuard } from '../guard-mark.ts';
import type { HeroFxProfile } from './types.ts';

export const bastionFx = {
  tint: '#ffbf77',
  sprite: 'spark_05',
  guard: shieldGuard,
} as const satisfies HeroFxProfile;
