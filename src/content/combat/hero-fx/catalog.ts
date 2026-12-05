import { HERO_IDS, type HeroId, type HeroKit } from '#game/heroes/hero-id.ts';
import { skillKeys, type SkillId } from '#game/combat/skill-rule.ts';
import type { ArrowColors, HeroFxProfile, HeroKitFxProfile, SkillFxProfile } from './types.ts';
import { abyssFx } from './abyss.ts';
import { aliceFx } from './alice.ts';
import { bastionFx } from './bastion.ts';
import { drizzFx } from './drizz.ts';
import { dwightFx } from './dwight.ts';
import { flareFx } from './flare.ts';
import { freesiaFx } from './freesia.ts';
import { frozeFx } from './froze.ts';
import { hammerFx } from './hammer.ts';
import { hofFx } from './hof.ts';
import { jadeFx } from './jade.ts';
import { kaikenFx } from './kaiken.ts';
import { kaliFx } from './kali.ts';
import { longshotFx } from './longshot.ts';
import { magnusFx } from './magnus.ts';
import { rendFx } from './rend.ts';
import { rildinFx } from './rildin.ts';
import { rimeFx } from './rime.ts';
import { swiftFx } from './swift.ts';
import { theresaFx } from './theresa.ts';
import { valletFx } from './vallet.ts';

const profiles: Record<HeroKit, HeroKitFxProfile> & Partial<Record<HeroId, HeroFxProfile>> = {
  abyss: abyssFx,
  alice: aliceFx,
  bastion: bastionFx,
  drizz: drizzFx,
  dwight: dwightFx,
  flare: flareFx,
  freesia: freesiaFx,
  froze: frozeFx,
  hammer: hammerFx,
  hof: hofFx,
  jade: jadeFx,
  kaiken: kaikenFx,
  kali: kaliFx,
  longshot: longshotFx,
  magnus: magnusFx,
  rend: rendFx,
  rildin: rildinFx,
  rime: rimeFx,
  swift: swiftFx,
  theresa: theresaFx,
  vallet: valletFx,
};

const skills = new Map<SkillId, SkillFxProfile>();
for (const hero of HERO_IDS) {
  for (const key of skillKeys) {
    const visual = profiles[hero]?.skills?.[key];
    if (visual) skills.set(`${hero}:${key}`, visual);
  }
}

export function heroFx(hero: HeroKit): HeroKitFxProfile;
export function heroFx(hero: HeroId): HeroFxProfile | undefined;
export function heroFx(hero: HeroId) {
  return profiles[hero];
}

/**
 * The arrow colours of a shot under `hero`'s profile, fired by a combatant holding `powers`.
 * The last held power that recolours the arrows wins. Undefined when the shots are not arrows.
 */
export function arrowColors(
  hero: HeroId,
  powers: Readonly<Record<string, number>> | undefined,
): ArrowColors | undefined {
  const fx = profiles[hero];
  let colors = fx?.arrowColors;
  if (!colors || !powers || !fx?.powers) return colors;
  for (const [id, style] of Object.entries(fx.powers))
    if (powers[id] && style.arrowColors) colors = style.arrowColors;
  return colors;
}

export function skillFx(id: SkillId | undefined) {
  return id === undefined ? undefined : skills.get(id);
}
