import type { HeroSoundProfile, VoicedSkill } from './types.ts';

/** R plays its signature line. Only an explicitly mapped skill can use an attack grunt. */
export function heroVoice(
  hero: string,
  skill?: Exclude<VoicedSkill, 'r'>,
): NonNullable<HeroSoundProfile['voice']> {
  return {
    r: [`${hero}-voice-ult`],
    ...(skill && { [skill]: [`${hero}-voice-attack1`, `${hero}-voice-attack2`] }),
  };
}
