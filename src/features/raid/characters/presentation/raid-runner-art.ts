import type { RaidHero } from '#game/raid/heroes/hero-id.ts';
import type { battleOutfit } from '#content/characters/catalogs/battle-outfits.ts';
import { characterPortrait } from '#content/characters/catalogs/character-assets.ts';
import { characterArt, illustrationSrcset } from '#content/characters/catalogs/gallery.ts';
import { translate } from '#content/locales/locale.ts';
import { loadImagePreview } from '../../../../ui/image-preview.ts';

export function setRunnerArt(
  image: HTMLImageElement,
  hero: RaidHero,
  thumbnail = false,
  outfit?: ReturnType<typeof battleOutfit>,
  status?: HTMLElement,
) {
  const source = outfit?.image ?? characterArt(hero);
  if (image.dataset.hero === hero && image.dataset.art === source) return;
  image.dataset.art = source;
  image.dataset.hero = hero;
  if (status) status.textContent = translate('ui', 'artLoading');
  void loadImagePreview(image, {
    src: source,
    srcset: thumbnail ? illustrationSrcset(source) : undefined,
    sizes: '(max-height: 500px) 28vw, 35vw',
    fallback: outfit?.portrait ?? characterPortrait(hero),
    ready() {
      if (status) status.textContent = '';
    },
    failed() {
      if (status) status.textContent = translate('ui', 'artError');
    },
  });
}
