import type { HeroId } from '#game/heroes/hero-id.ts';
import { setSkillIcon } from '../../../combat/skill-icon.ts';

export function skillLabel(hero: HeroId, index: number, text: string) {
  const label = document.createElement('span');
  label.className = 'raid-pick-skill';
  const image = document.createElement('img');
  image.width = image.height = 24;
  setSkillIcon(image, hero, index);
  label.append(image, text);
  return label;
}
