export const characterAssetRoot = (hero: string) => './assets/raid/characters/' + hero + '/';

export const characterPortrait = (hero: string) =>
  characterAssetRoot(hero) + 'portraits/' + hero + '.webp';
export const characterFace = (hero: string) =>
  characterAssetRoot(hero) + 'pick-faces/' + hero + '.webp';
export const characterSkinPreview = (hero: string, skin: string) =>
  characterAssetRoot(hero) + 'skin-previews/' + hero + '-' + skin + '.webp';
export const characterSkillIcon = (hero: string, index: number) =>
  characterAssetRoot(hero) + 'skill-icons/' + hero + index + '.png';
export const characterFallbackModel = (hero: string) =>
  characterAssetRoot(hero) + 'models/fallback/' + hero + '.glb';

/** Earlier GLBs exported the death take as `fall`. */
export const characterAnimationId = (name: string) => (name === 'fall' ? 'death' : name);
