import { draftCatalog as entries } from '#content/characters/catalogs/draft-catalog.ts';
import { battleOutfit } from '#content/characters/catalogs/battle-outfits.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import type { CombatLoadout, RageLoadout } from '#game/combat/combat-loadout.ts';
import { heroLoadoutFields } from '#content/combat/hero-loadout-fields.ts';
import { bonusText } from '#content/items/stat-labels.ts';
import { isGearPage, type GearPage } from '#content/items/gear-pages.ts';
import { equipmentModifiers, skinBonus } from './skin-options.ts';

export type CatalogHero = keyof typeof entries;
export function hasDraftCatalog(hero: HeroId): hero is CatalogHero {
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

export type SkillRanks = [number, number, number];
export interface RaidBattleLoadout extends CombatLoadout {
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
export function draftSkinOption(hero: HeroId, art: unknown) {
  if (!hasDraftCatalog(hero) || typeof art !== 'string') return;
  return selectableSkins(hero).find((skin) => skin.art === art && skinBonus(skin.effect));
}
export function draftModifiers(hero: HeroId, loadout?: RaidBattleLoadout) {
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

export function draftRageLoadout(hero: CatalogHero, preset: DraftPreset): RageLoadout | undefined {
  const { rank, rageBonus } = heroLoadoutFields[hero] ?? {};
  if (rank && preset.ranks[rank.skill] > 1) return { [rank.field]: preset.ranks[rank.skill] };
  if (
    rageBonus &&
    entries[hero].skins.some((s) => s.art === preset.option && s.effect === rageBonus.skinEffect)
  )
    return { [rageBonus.field]: true };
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
