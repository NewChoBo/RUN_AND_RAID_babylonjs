import {
  characterLabel,
  characterName,
  illustrations,
  illustrationSrcset,
} from '#content/characters/catalogs/gallery.ts';
import { getLocale, t } from '#content/locales/locale.ts';
import { raidAnimationLabel } from '#content/locales/raid-animation.ts';
import { characterFace } from '#content/characters/catalogs/character-assets.ts';
import { officialGuides } from '#content/characters/catalogs/official-guides.ts';
import { outfitCatalog, outfitName } from '#content/characters/catalogs/battle-outfits.ts';
import { versionedModelUrl } from '#content/characters/catalogs/model-url.ts';
import { heroOutfits } from '#content/characters/catalogs/outfits.ts';
import { HERO_IDS, isOriginalHero } from '#game/heroes/hero-id.ts';
import {
  raidDisplaySkillRange,
  raidDisplaySkillCooldown,
} from '#content/raid/balance/hero-display.ts';
import { RAID_HZ } from '#game/raid/raid-rules.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import { battleIconIndex, skillIconPath } from '../../combat/skill-icon.ts';
import {
  mountShopGallery,
  type GallerySection,
  type GallerySkill,
  type GalleryTab,
} from '../../shop/shop.ts';

const sections: Record<GalleryTab, GallerySection> = {
  characters: { art: [], models: [] },
  gallery: { art: [], models: [] },
};
const outfitsById = new Map(outfitCatalog.map((outfit) => [outfit.id, outfit]));
const matched = outfitCatalog.filter((outfit) => outfit.image && isOriginalHero(outfit.group));
const matchedIds = new Set(matched.map((outfit) => outfit.id));
for (const i of illustrations) {
  const pairs = matched.filter((o) => o.skinInfo?.art === i.caption);
  const srcset = illustrationSrcset(i.image);
  if (!pairs.length) {
    sections.gallery.art.push({ group: i.hero, title: i.caption, url: i.image, srcset });
  }
  for (const o of pairs) {
    sections.characters.art.push({
      group: characterName(o.group),
      title: outfitName(o, getLocale()),
      url: i.image,
      srcset,
      isDefault: o.skin === 'default',
      outfitId: o.id,
    });
  }
}
for (const o of heroOutfits) {
  const id = o.group + '/' + o.skin;
  const outfit = outfitsById.get(id);
  const item = {
    group: characterName(o.group),
    title: outfit ? outfitName(outfit, getLocale()) : o.skin,
    url: o.model,
    isDefault: o.skin === 'default',
    outfitId: id,
  };
  sections[matchedIds.has(id) ? 'characters' : 'gallery'].models.push(item);
}

const heroByName = new Map(HERO_IDS.map((hero) => [characterName(hero), hero]));
const number = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 });
const skillSlots = [
  ['Q', 'Pulse'],
  ['W', 'Bolt'],
  ['E', 'Field'],
  ['R', 'Fury'],
] as const;

function skills(group: string): readonly GallerySkill[] {
  const hero = heroByName.get(group);
  if (!isOriginalHero(hero)) return [];
  const passive = officialGuides[hero]?.passive;
  return [
    {
      key: 'P',
      name: getLocale() === 'ko' && passive ? passive : t('ui', 'passiveSlot'),
      icon: skillIconPath(hero, 0),
      description: t('combat', `${hero}Info`),
    },
    ...skillSlots.map(([key, suffix], index) => {
      const slot = index as Skill;
      const seconds = raidDisplaySkillCooldown(hero, slot) / RAID_HZ;
      const range = raidDisplaySkillRange(hero, slot);
      const details = [];
      if (seconds > 0)
        details.push(t('ui', 'shopSkillCooldown', { seconds: number.format(seconds) }));
      if (range > 0) details.push(t('aim', 'aimRange', { range: number.format(range) }));
      return {
        key,
        name: t('combat', `${hero}${suffix}`),
        icon: skillIconPath(hero, battleIconIndex(hero, slot)),
        description: details.join(' · '),
      };
    }),
  ];
}

const closePicker = mountShopGallery(document.querySelector<HTMLElement>('#shop-gallery')!, {
  sections,
  initialHero: '해머',
  characterLabel,
  characterPortrait(group) {
    const hero = heroByName.get(group);
    return hero && characterFace(hero);
  },
  heroId(group) {
    return heroByName.get(group);
  },
  objectiveDamageLabel(scale) {
    return t('heroStats', 'wagonDamageScale', { percent: number.format(scale * 100) });
  },
  fxArena: async () => (await import('./raid-fx-arena.ts')).raidFxArena,
  skills,
  animationLabel: raidAnimationLabel,
  modelUrl: versionedModelUrl,
});
window.addEventListener('hashchange', () => {
  if (location.hash !== '#/shop') closePicker();
});
