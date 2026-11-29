import { getLocale } from '../../../content/locales/locale.ts';
import { raidText } from '../../../content/locales/run-and-raid.ts';
import { uiText } from '../../../content/locales/ui.ts';
import { battleOutfit, outfitName } from '../../../content/raid/catalogs/battle-outfits.ts';
import type { RaidHero } from '../../../game/raid/heroes/hero-id.ts';

export interface LoadingPlayer {
  slot: number;
  actor: number;
  name?: string;
  outfit?: string;
}

export function matchLoadingRoster(
  heroes: readonly RaidHero[],
  humans: LoadingPlayer[],
  self: number,
) {
  return heroes.map((hero, slot) => {
    const player = humans.find((human) => human.slot === slot);
    const outfit = battleOutfit(hero, player?.outfit);
    const own = slot === self;
    const name =
      player?.name?.trim() ||
      (player ? uiText('chatPlayer', { actor: player.actor }) : raidText('bot'));
    const champion = raidText(hero);
    const skin = outfit && outfit.skin !== 'default' ? outfitName(outfit, getLocale()) : '';
    return {
      slot,
      hero,
      outfit,
      champion: skin && !skin.includes(champion) ? skin + ' · ' + champion : skin || champion,
      player: own ? name + ' · ' + raidText('you') : name,
    };
  });
}
export type MatchLoadingRoster = ReturnType<typeof matchLoadingRoster>;
