import { heroKit, ORIGINAL_HERO_IDS, type HeroId } from '#game/heroes/hero-id.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import { frozeAssets } from '#content/characters/froze/assets.ts';
import { characterSkillIcon } from '#content/characters/catalogs/character-assets.ts';

export function battleIconIndex(hero: HeroId, slot: Skill, shieldMode = false) {
  hero = heroKit(hero);
  // The fourth button names the mode the player will enter.
  if (hero === 'magnus') return slot === 3 ? (shieldMode ? 4 : 8) : slot + (shieldMode ? 5 : 1);
  return slot + 1;
}

export function skillIconPath(hero: HeroId, index: number) {
  const kit = heroKit(hero);
  if (
    !ORIGINAL_HERO_IDS.some((id) => id === kit) ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= (kit === 'magnus' ? 9 : 5)
  )
    return;
  if (kit === 'froze') return frozeAssets.skillIcons[index];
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
