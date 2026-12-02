import { characterAnimationId } from '#content/characters/catalogs/character-assets.ts';
import { translate } from './locale.ts';

export function raidAnimationLabel(clipId: string) {
  return translate('animation', characterAnimationId(clipId), {}, clipId);
}
