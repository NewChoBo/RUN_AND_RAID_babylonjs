import { hasDraftCatalog } from '../../../../content/raid/draft/draft-loadout.ts';
import {
  characterFace,
  characterPortrait,
} from '../../../../content/raid/catalogs/character-assets.ts';
import { heroKit, type HeroKit, type RaidHero } from '../../../../game/raid/heroes/hero-id.ts';

// Square crop in source coordinates, measured from the upper left.
type Crop = readonly [left: number, top: number, side: number];

// The bundled model portraits are square. These coordinates are percentages.
const portraitCrops: Record<HeroKit, Crop> = {
  hammer: [31, 6, 39],
  longshot: [33, 13, 34],
  flare: [43, 8, 22],
  alice: [31, 18, 35],
  hof: [19, 9, 62],
  kali: [33, 11, 34],
  kaiken: [33, 13, 34],
  abyss: [34, 12, 32],
  froze: [40, 6, 21],
  magnus: [35, 7, 35],
  swift: [33, 13, 34],
  rildin: [33, 13, 34],
  jade: [33, 12, 34],
  theresa: [14, 5, 24],
  drizz: [32, 3, 35],
  vallet: [16, 7, 27],
  freesia: [38, 17, 27],
  rend: [28, 32, 60],
  bastion: [24, 33, 64],
  rime: [28, 39, 60],
};

function cropImage(image: HTMLImageElement, [left, top, side]: Crop, width: number) {
  image.style.left = (-100 * left) / side + '%';
  image.style.top = (-100 * top) / side + '%';
  image.style.width = (100 * width) / side + '%';
}

export function addPickFace(card: HTMLElement, hero: RaidHero) {
  const image = document.createElement('img');
  image.alt = '';
  image.dataset.hero = hero;
  image.loading = 'lazy';
  const kit = heroKit(hero);
  const showModel = () => {
    if (kit === hero) {
      cropImage(image, portraitCrops[kit], 100);
      image.src = characterPortrait(hero);
    } else image.src = characterFace(hero);
  };
  if (hasDraftCatalog(hero)) {
    image.onerror = () => {
      image.onerror = null;
      showModel();
    };
    image.src = characterFace(hero);
  } else showModel();
  card.append(image);
}
