import { phaseAuras } from '../phase-aura.ts';
import type { HeroFxProfile } from './types.ts';

export const dwightFx = {
  skills: {
    e: {
      phaseAura: phaseAuras.void,
    },
  },
} as const satisfies HeroFxProfile;
