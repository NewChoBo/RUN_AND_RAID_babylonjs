import { heroKit, ORIGINAL_HERO_IDS, type HeroId } from '#game/heroes/hero-id.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import { skillIconSheet } from '#content/characters/skill-icon-sheets.ts';
import { characterSkillIcon } from '#content/characters/catalogs/character-assets.ts';

export function battleIconIndex(hero: HeroId, slot: Skill, shieldMode = false) {
  const sheet = skillIconSheet(heroKit(hero));
  return ((shieldMode && sheet.shieldSlots) || sheet.slots)[slot];
}

export function skillIconPath(hero: HeroId, index: number) {
  const kit = heroKit(hero);
  if (
    !ORIGINAL_HERO_IDS.some((id) => id === kit) ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= skillIconSheet(kit).count
  )
    return;
  return characterSkillIcon(kit, index);
}

export function setSkillIcon(image: HTMLImageElement, hero: HeroId, index: number) {
  const source = skillIconPath(hero, index);
  if (image.dataset.source === (source ?? '')) return;
  image.hidden = true;
  image.alt = '';
  image.draggable = false;
  image.onload = null;
  image.dataset.source = source ?? '';
  if (!source) {
    image.removeAttribute('src');
    return;
  }
  image.onload = () => {
    image.hidden = false;
  };
  image.src = source;
}
