import type { RageLoadout } from '#game/combat/combat-loadout.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';

export {
  rageDamageToFull as raidRageDamageToFull,
  rageGain as raidRageGain,
  swiftRageBonusPercent,
} from '#content/combat/hero-rage.ts';
export type { RageLoadout as RaidRageLoadout };

export function normalizeRaidRageLoadout(hero: HeroId, loadout?: RageLoadout): RageLoadout {
  const rank = loadout?.counterRank;
  if (hero === 'rildin' && rank !== undefined && Number.isInteger(rank) && rank >= 2 && rank <= 4)
    return { counterRank: rank };
  const shieldRank = loadout?.iceShieldRank;
  if (
    hero === 'froze' &&
    shieldRank !== undefined &&
    Number.isInteger(shieldRank) &&
    shieldRank >= 2 &&
    shieldRank <= 4
  )
    return { iceShieldRank: shieldRank };
  if (hero === 'swift' && loadout?.swiftRageBonus === true) return { swiftRageBonus: true };
  return {};
}
