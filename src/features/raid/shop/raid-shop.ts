import {
  characterLabel,
  characterName,
  illustrations,
  illustrationSrcset,
} from '#content/raid/catalogs/gallery.ts';
import { getLocale } from '#content/locales/locale.ts';
import { raidAnimationLabel } from '#content/locales/raid-animation.ts';
import { uiText } from '#content/locales/ui.ts';
import { raidText } from '#content/locales/run-and-raid.ts';
import { characterFace } from '#content/raid/catalogs/character-assets.ts';
import { officialGuides } from '#content/raid/catalogs/official-guides.ts';
import { outfitCatalog, outfitName } from '#content/raid/catalogs/battle-outfits.ts';
import { raidModelUrl } from '#content/raid/catalogs/model-url.ts';
import { raidOutfits } from '#content/raid/catalogs/outfits.ts';
import { HERO_IDS, isOriginalRaidHero } from '#game/raid/heroes/hero-id.ts';
import { raidSkill, raidSkillCooldown } from '#game/raid/heroes/hero-catalog.ts';
import { RAID_HZ } from '#game/raid/raid-rules.ts';
import type { Skill } from '#game/raid/raid-view.ts';
import { battleIconIndex, skillIconPath } from '../characters/presentation/raid-skill-icon.ts';
import {
  mountShopGallery,
  type GallerySection,
  type GallerySkill,
  type GalleryTab,
} from '../../shop/shop.ts';

const sections: Record<GalleryTab, GallerySection> = {
  characters: { art: [], models: [] },
  skins: { art: [], models: [] },
  gallery: { art: [], models: [] },
};
const outfitsById = new Map(outfitCatalog.map((outfit) => [outfit.id, outfit]));
const matched = outfitCatalog.filter((outfit) => outfit.image && isOriginalRaidHero(outfit.group));
const matchedTabs = new Map(
  matched.map((outfit) => [outfit.id, outfit.skin === 'default' ? 'characters' : 'skins'] as const),
);
for (const i of illustrations) {
  const pairs = matched.filter((o) => o.skinInfo?.art === i.caption);
  const srcset = illustrationSrcset(i.image);
  if (!pairs.length) {
    sections.gallery.art.push({ group: i.hero, title: i.caption, url: i.image, srcset });
  }
  for (const o of pairs) {
    sections[o.skin === 'default' ? 'characters' : 'skins'].art.push({
      group: characterName(o.group),
      title: outfitName(o, getLocale()),
      url: i.image,
      srcset,
      isDefault: o.skin === 'default',
      outfitId: o.id,
    });
  }
}
for (const o of raidOutfits) {
  const id = o.group + '/' + o.skin;
  const outfit = outfitsById.get(id);
  const section = sections[matchedTabs.get(id) ?? 'gallery'];
  section.models.push({
    group: characterName(o.group),
    title: outfit ? outfitName(outfit, getLocale()) : o.skin,
    url: o.model,
    isDefault: o.skin === 'default',
    outfitId: id,
  });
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
  if (!isOriginalRaidHero(hero)) return [];
  const passive = officialGuides[hero]?.passive;
  return [
    {
      key: 'P',
      name: getLocale() === 'ko' && passive ? passive : uiText('passiveSlot'),
      icon: skillIconPath(hero, 0),
      description: raidText(`${hero}Info`),
    },
    ...skillSlots.map(([key, suffix], index) => {
      const slot = index as Skill;
      const rule = raidSkill(hero, slot);
      const seconds = raidSkillCooldown(hero, slot) / RAID_HZ;
      const range =
        rule.attack.kind === 'projectile'
          ? rule.attack.flight.reach
          : 'range' in rule
            ? rule.range
            : 0;
      const details = [];
      if (seconds > 0)
        details.push(uiText('shopSkillCooldown', { seconds: number.format(seconds) }));
      if (range > 0) details.push(raidText('aimRange', { range: number.format(range) }));
      return {
        key,
        name: raidText(`${hero}${suffix}`),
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
  skills,
  animationLabel: raidAnimationLabel,
  modelUrl: raidModelUrl,
});
window.addEventListener('hashchange', () => {
  if (location.hash !== '#/shop') closePicker();
});
