import { characterAssetRoot } from './character-assets.ts';

export const characterMaterialTexture = (hero: string, file: string) =>
  characterAssetRoot(hero) + 'materials/' + file;
