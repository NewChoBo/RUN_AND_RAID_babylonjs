import { characterAnimationId } from '#content/characters/catalogs/character-assets.ts';
import { defineMessages } from './locale.ts';
import { english } from './en/raid-animation.ts';
import { korean } from './ko/raid-animation.ts';

const animationText = defineMessages('animation', english, korean);

export function raidAnimationLabel(clipId: string) {
  const name = characterAnimationId(clipId);
  return Object.hasOwn(english, name) ? animationText(name as keyof typeof english) : clipId;
}
