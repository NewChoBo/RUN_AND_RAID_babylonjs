import { heroKit, ORIGINAL_HERO_IDS, type RaidHero } from '../../../../game/raid/heroes/hero-id.ts';
import type { Skill } from '../../../../game/raid/raid-match.ts';
import { frozeAssets } from '../../../../content/raid/characters/froze/assets.ts';
import { characterSkillIcon } from '../../../../content/raid/catalogs/character-assets.ts';

export function battleIconIndex(hero: RaidHero, slot: Skill, shieldMode = false) {
  hero = heroKit(hero);
  // The fourth button names the mode the player will enter.
  if (hero === 'magnus') return slot === 3 ? (shieldMode ? 4 : 8) : slot + (shieldMode ? 5 : 1);
  return slot + 1;
}

export function skillIconPath(hero: RaidHero, index: number) {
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

export function setSkillIcon(image: HTMLImageElement, hero: RaidHero, index: number) {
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

export function skillLabel(hero: RaidHero, index: number, text: string) {
  const label = document.createElement('span');
  label.className = 'raid-pick-skill';
  const image = document.createElement('img');
  image.width = image.height = 24;
  setSkillIcon(image, hero, index);
  label.append(image, text);
  return label;
}
