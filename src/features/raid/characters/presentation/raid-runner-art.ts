import type { RaidHero } from '../../../../game/raid/heroes/hero-id.ts';
import type { battleOutfit } from '../../../../content/raid/catalogs/battle-outfits.ts';
import { characterPortrait } from '../../../../content/raid/catalogs/character-assets.ts';
import { characterArt, illustrationSrcset } from '../../../../content/raid/catalogs/gallery.ts';

export function setRunnerArt(
  image: HTMLImageElement,
  hero: RaidHero,
  thumbnail = false,
  outfit?: ReturnType<typeof battleOutfit>,
) {
  const source = outfit?.image ?? characterArt(hero);
  if (image.dataset.hero === hero && image.dataset.art === source) return;
  image.dataset.art = source;
  image.dataset.hero = hero;
  const fallback = outfit?.portrait ?? characterPortrait(hero);
  image.onerror =
    source === fallback
      ? null
      : () => {
          image.onerror = null;
          image.removeAttribute('srcset');
          image.removeAttribute('sizes');
          image.src = fallback;
        };
  const candidates = thumbnail && illustrationSrcset(source);
  if (candidates) {
    image.sizes = '(max-height: 500px) 28vw, 35vw';
    image.srcset = candidates;
  } else {
    image.removeAttribute('srcset');
    image.removeAttribute('sizes');
  }
  image.src = source;
}
