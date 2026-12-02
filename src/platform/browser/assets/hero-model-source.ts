import { battleOutfit } from '#content/characters/catalogs/battle-outfits.ts';
import { characterFallbackModel } from '#content/characters/catalogs/character-assets.ts';
import { versionedModelUrl } from '#content/characters/catalogs/model-url.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';

const installed = import.meta.glob<{ file: string }>('../../../content/raid/ready-heroes/*.json', {
  eager: true,
  import: 'default',
});

/** Baked player models carry their authored materials and weapons across web renderers. */
export function heroModelSource(hero: HeroId, outfit?: string) {
  const original = battleOutfit(hero, outfit) ?? battleOutfit(hero, hero + '/default');
  const local = installed['../../../content/raid/ready-heroes/' + hero + '.json'];
  if (
    !original &&
    local &&
    new RegExp('^playable/' + hero + '-[a-f0-9]{16}\\.glb$').test(local.file)
  ) {
    return { url: './player-assets/' + local.file, authored: true, loop: 'run', clips: undefined };
  }
  if (original) {
    return {
      url: versionedModelUrl(original.model),
      outfitId: original.id,
      authored: true,
      loop: original.clips?.includes('run')
        ? 'run'
        : original.group === 'demonslayer' && original.clips?.includes('Animation')
          ? 'Animation'
          : undefined,
      clips: original.clips,
    };
  }
  return {
    url: versionedModelUrl(characterFallbackModel(hero)),
    authored: false,
    loop: 'run',
    clips: undefined,
  };
}
