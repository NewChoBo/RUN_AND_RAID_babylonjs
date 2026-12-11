import { HERO_IDS, heroKit, type HeroId, type HeroKit } from '#game/heroes/hero-id.ts';
import { skillKeys, type SkillId } from '#game/combat/skills/skill-rule.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import type { ArrowColors, HeroFxProfile, HeroKitFxProfile, SkillFxProfile } from './types.ts';
import type { CombatElement } from '#game/combat/element.ts';
import { elementLooks } from '../element-looks.ts';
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

/**
 * How long and bright a swung weapon's trail is in play, as shares of its stroke's own tail and
 * light. A long, bright wake made swings read as slow; a short one leaves only the line the blade
 * just cut. The settings can turn trails off.
 */
export const weaponTrailLook = { length: 0.55, brightness: 0.7 } as const;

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

/** How `element` looks on an attack laid over with it. */
export function elementLook(element: CombatElement) {
  return elementLooks[element];
}

/**
 * The arrow colours of a shot under `hero`'s profile: the hero's own, or the element's when an
 * infusion lays one over the attack. Undefined when the hero's shots are not arrows.
 */
export function arrowColors(
  hero: HeroId,
  element: CombatElement | undefined,
): ArrowColors | undefined {
  const own = profiles[hero]?.arrowColors;
  return own && element ? elementLooks[element].arrows : own;
}

/**
 * The models `hero`'s effects place in the world for the skin an outfit id names, such as
 * `hof/western`, or for the hero's default skin.
 */
export function heroEffectModels(hero: HeroId, outfit?: string | null): readonly string[] {
  const models = profiles[hero]?.effectModels ?? profiles[heroKit(hero)].effectModels;
  if (!models) return [];
  const skin = outfit?.split('/')[1];
  return (skin !== undefined && models[skin]) || models.default || [];
}

/**
 * The turrets `hero` sets down, for the skin an outfit id names: how they look, the model of each
 * slot and where each slot's gun fires from. Undefined for a hero without turrets.
 */
export function heroTurrets(hero: HeroId, outfit?: string | null) {
  const style = profiles[hero]?.turrets ?? profiles[heroKit(hero)].turrets;
  if (!style) return undefined;
  const skin = outfit?.split('/')[1];
  const muzzles = (skin !== undefined && style.muzzles[skin]) || style.muzzles.default || [];
  return { style, models: heroEffectModels(hero, outfit), muzzles };
}

/**
 * The hologram `hero` shows where `skill` will set something down, with the model for the skin
 * its outfit names. Undefined when the skill sets nothing down or the model is missing.
 */
export function summonPreview(hero: HeroId, outfit: string | null | undefined, skill: Skill) {
  const key = skillKeys[skill];
  const style =
    profiles[hero]?.skills?.[key]?.summonPreview ??
    profiles[heroKit(hero)].skills?.[key]?.summonPreview;
  const model = style && heroEffectModels(hero, outfit)[style.model];
  return model ? { ...style, model } : undefined;
}

export function skillFx(id: SkillId | undefined) {
  return id === undefined ? undefined : skills.get(id);
}
