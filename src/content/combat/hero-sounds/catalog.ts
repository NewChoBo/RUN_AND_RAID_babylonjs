import type { HeroId } from '#game/heroes/hero-id.ts';
import { soundTakes } from '../sound-takes.ts';
import { abyssSounds } from './abyss.ts';
import { aliceSounds } from './alice.ts';
import { drizzSounds } from './drizz.ts';
import { flareSounds } from './flare.ts';
import { freesiaSounds } from './freesia.ts';
import { frozeSounds } from './froze.ts';
import { hammerSounds } from './hammer.ts';
import { hofSounds } from './hof.ts';
import { jadeSounds } from './jade.ts';
import { kaikenSounds } from './kaiken.ts';
import { kaliSounds } from './kali.ts';
import { longshotSounds } from './longshot.ts';
import { magnusSounds } from './magnus.ts';
import { rildinSounds } from './rildin.ts';
import { swiftSounds } from './swift.ts';
import { theresaSounds } from './theresa.ts';
import { valletSounds } from './vallet.ts';
import {
  soundSlots,
  soundStages,
  type HeroSoundProfile,
  type KitSounds,
  type StageSound,
} from './types.ts';

export * from './types.ts';

/** Heroes without a profile (practice kits, survival monsters) keep the shared synthesized sounds. */
const profiles: Partial<Record<HeroId, HeroSoundProfile>> = {
  abyss: abyssSounds,
  alice: aliceSounds,
  drizz: drizzSounds,
  flare: flareSounds,
  freesia: freesiaSounds,
  froze: frozeSounds,
  hammer: hammerSounds,
  hof: hofSounds,
  jade: jadeSounds,
  kaiken: kaikenSounds,
  kali: kaliSounds,
  longshot: longshotSounds,
  magnus: magnusSounds,
  rildin: rildinSounds,
  swift: swiftSounds,
  theresa: theresaSounds,
  vallet: valletSounds,
};

export function heroSounds(hero: HeroId | undefined): HeroSoundProfile | undefined {
  return hero === undefined ? undefined : profiles[hero];
}

/** Whether a generated sound has an adopted take to play. */
export const soundAdopted = (id: string) => Boolean(soundTakes[id]?.length);

export const stageIds = (sound: StageSound | undefined): string[] =>
  sound === undefined
    ? []
    : (Array.isArray(sound) ? sound : [sound]).map((ref: string | { id: string }) =>
        typeof ref === 'string' ? ref : ref.id,
      );

function kitIds(kit: KitSounds | undefined) {
  const ids: string[] = [];
  for (const slot of soundSlots) {
    const skill = kit?.[slot];
    if (!skill) continue;
    for (const stage of [skill, ...(skill.steps ?? [])])
      for (const name of soundStages) ids.push(...stageIds(stage[name]));
  }
  return ids;
}

/** Every generated sound a hero's profile names: what to load when the hero joins a match. */
export function heroSoundIds(hero: HeroId | undefined): string[] {
  const profile = heroSounds(hero);
  if (!profile) return [];
  const ids = [
    ...kitIds(profile),
    ...kitIds(profile.forms?.shield),
    ...Object.values(profile.cues ?? {}).flatMap(stageIds),
    ...Object.values(profile.voice ?? {}).flat(),
  ];
  return [...new Set(ids)].filter(soundAdopted);
}
