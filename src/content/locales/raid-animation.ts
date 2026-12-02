import { characterAnimationId } from '#content/characters/catalogs/character-assets.ts';
import { t } from './locale.ts';

export function raidAnimationLabel(clipId: string) {
  return t('animation', characterAnimationId(clipId), {}, clipId);
}
