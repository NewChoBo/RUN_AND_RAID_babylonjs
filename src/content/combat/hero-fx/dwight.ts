import type { HeroFxProfile } from './types.ts';
import { abyssFx } from './abyss.ts';

export const dwightFx = {
  skills: {
    e: {
      phaseAura: abyssFx.skills.e.phaseAura,
    },
  },
} as const satisfies HeroFxProfile;
