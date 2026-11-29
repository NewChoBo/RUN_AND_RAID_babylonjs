import entries from './draft-catalog.json' with { type: 'json' };
import { battleOutfit } from './battle-outfits.ts';
import type { RaidHero } from '../../game/raid/heroes/hero-id.ts';
import type { RaidRageLoadout } from './rage.ts';
import {
  bonusText,
  equipmentModifiers,
  isGearPage,
  skinBonus,
  type GearPage,
} from './equipment.ts';
export { equipmentPages, type GearPage } from './equipment.ts';

export type CatalogHero = keyof typeof entries;
export function hasDraftCatalog(hero: RaidHero): hero is CatalogHero {
  return Object.hasOwn(entries, hero);
}
export const draftCatalog = entries;
export function selectableSkins(hero: CatalogHero) {
  return entries[hero].skins.filter((skin) => battleOutfit(hero, hero + '/' + skin.modelSkin));
}

export function effectFor(key: string | null) {
  const effect = skinBonus(key);
  if (effect) return bonusText(effect);
}

const gearIcons = {
  sword:
    'https://cafeptthumb-phinf.pstatic.net/20140424_295/chivalrykgt_1398331683688MMcMK_PNG/sword0.png?type=w800',
  necklace:
    'https://cafeptthumb-phinf.pstatic.net/20140424_78/chivalrykgt_1398331786894GMFzX_PNG/amulet0.png?type=w800',
  helmet:
    'https://cafeptthumb-phinf.pstatic.net/20140424_244/chivalrykgt_1398331982881NHRC5_PNG/helmet0.png?type=w800',
  armor:
    'https://cafeptthumb-phinf.pstatic.net/20140424_75/chivalrykgt_1398331869739RqapD_PNG/armor0.png?type=w800',
  shield:
    'https://cafeptthumb-phinf.pstatic.net/20140424_132/chivalrykgt_1398331811926l3Hsb_PNG/buckler1.png?type=w800',
  staff:
    'https://cafeptthumb-phinf.pstatic.net/20140424_220/chivalrykgt_1398331716703nmBYc_PNG/staff2.png?type=w800',
  cloak:
    'https://cafeptthumb-phinf.pstatic.net/20140424_291/chivalrykgt_139833184783597zQp_PNG/cloak1.png?type=w800',
  earring:
    'https://cafeptthumb-phinf.pstatic.net/20140424_23/chivalrykgt_1398331930470oKSGG_PNG/earring3.png?type=w800',
};
export const gearIcon = (item: keyof typeof gearIcons) => gearIcons[item];
export type SkillRanks = [number, number, number];
export interface RaidBattleLoadout extends RaidRageLoadout {
  readonly ranks?: Readonly<SkillRanks>;
  readonly gear?: GearPage;
  readonly skinOption?: string;
}

export const defaultSkillRanks = (): SkillRanks => [1, 1, 1];
export const maxSkillRank = 4;
export const skillRankBudget = 6;
export function isSkillRanks(value: unknown): value is SkillRanks {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    Array.from(value).every((n) => Number.isInteger(n) && n >= 1 && n <= maxSkillRank) &&
    value.reduce((sum, n) => sum + n, 0) <= skillRankBudget
  );
}
export function draftSkinOption(hero: RaidHero, art: unknown) {
  if (!hasDraftCatalog(hero) || typeof art !== 'string') return;
  return selectableSkins(hero).find((skin) => skin.art === art && skinBonus(skin.effect));
}
export function draftModifiers(hero: RaidHero, loadout?: RaidBattleLoadout) {
  const bonus = skinBonus(draftSkinOption(hero, loadout?.skinOption)?.effect ?? null);
  return equipmentModifiers(loadout?.gear, bonus);
}

export interface DraftPreset {
  ranks: SkillRanks;
  art: string;
  option: string;
  gear: GearPage;
}

export function draftPreset(hero: CatalogHero, saved?: Partial<DraftPreset> | null): DraftPreset {
  const skins = selectableSkins(hero);
  const first = skins[0]!.art;
  const ranks = saved?.ranks;
  return {
    ranks: isSkillRanks(ranks) ? [...ranks] : defaultSkillRanks(),
    art: skins.find((s) => s.art === saved?.art)?.art ?? first,
    option: draftSkinOption(hero, saved?.option)?.art ?? '',
    gear: isGearPage(saved?.gear) ? saved.gear : 'empty',
  };
}
export function remainingPoints(preset: DraftPreset) {
  return skillRankBudget - preset.ranks.reduce((sum, n) => sum + n, 0);
}

export function draftRageLoadout(
  hero: CatalogHero,
  preset: DraftPreset,
): RaidRageLoadout | undefined {
  if (hero === 'rildin' && preset.ranks[1] > 1) return { counterRank: preset.ranks[1] };
  if (hero === 'froze' && preset.ranks[2] > 1) return { iceShieldRank: preset.ranks[2] };
  if (
    hero === 'swift' &&
    draftCatalog.swift.skins.some((s) => s.art === preset.option && s.effect === 'rage')
  )
    return { swiftRageBonus: true };
}

export function draftBattleLoadout(
  hero: CatalogHero,
  preset: DraftPreset,
): RaidBattleLoadout | undefined {
  const ranks = preset.ranks.some((rank) => rank > 1)
    ? ([...preset.ranks] as SkillRanks)
    : undefined;
  const gear = preset.gear;
  const option = draftSkinOption(hero, preset.option)?.art;
  if (!ranks && gear === 'empty' && !option) return;
  return {
    ...(ranks && { ranks }),
    ...(gear !== 'empty' && { gear }),
    ...(option && { skinOption: option }),
  };
}
