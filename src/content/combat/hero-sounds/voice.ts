import type { HeroSoundProfile } from './types.ts';

/** The six lines every hero records (docs/restoration/VOICE-CASTING.md), by the event they answer. */
export function heroVoice(hero: string): NonNullable<HeroSoundProfile['voice']> {
  return {
    attack: [`${hero}-voice-attack1`, `${hero}-voice-attack2`],
    hurt: [`${hero}-voice-hurt1`, `${hero}-voice-hurt2`],
    ult: [`${hero}-voice-ult`],
    ko: [`${hero}-voice-ko`],
  };
}
