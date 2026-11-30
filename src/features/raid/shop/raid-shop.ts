import { characterLabel, characterName, illustrations } from '#content/raid/catalogs/gallery.ts';
import { getLocale } from '#content/locales/locale.ts';
import { outfitCatalog, outfitName } from '#content/raid/catalogs/battle-outfits.ts';
import { raidModelUrl } from '#content/raid/catalogs/model-url.ts';
import { raidOutfits } from '#content/raid/catalogs/outfits.ts';
import { isOriginalRaidHero } from '#game/raid/heroes/hero-id.ts';
import { mountShopGallery, type GalleryItem } from '../../shop/shop.ts';

const art: GalleryItem[] = illustrations.flatMap<GalleryItem>((i) => {
  const pairs = outfitCatalog.filter((o) => o.skinInfo?.art === i.caption);
  if (!pairs.length)
    return [{ group: i.hero, title: i.caption, url: i.image, isDefault: false, playable: false }];
  return pairs.map((o) => ({
    group: characterName(o.group),
    title: outfitName(o, getLocale()),
    url: i.image,
    isDefault: o.skin === 'default',
    outfitId: o.id,
    playable: o.playable && isOriginalRaidHero(o.group),
  }));
});
const models: GalleryItem[] = raidOutfits.map((o) => {
  const id = o.group + '/' + o.skin;
  const pair = outfitCatalog.find((item) => item.id === id);
  return {
    group: characterName(o.group),
    title: pair ? outfitName(pair, getLocale()) : o.skin,
    url: o.model,
    isDefault: o.skin === 'default',
    outfitId: id,
    playable: !!pair?.playable && isOriginalRaidHero(o.group),
  };
});

const closePicker = mountShopGallery(document.querySelector<HTMLElement>('#shop-gallery')!, {
  art,
  models,
  initialHero: '해머',
  characterLabel,
  modelUrl: raidModelUrl,
});
window.addEventListener('hashchange', () => {
  if (location.hash !== '#/shop') closePicker();
});
