import { heroLoadoutFields } from '#content/combat/hero-loadout-fields.ts';
import { normalizeRaidRageLoadout } from '#content/raid/balance/rage.ts';
import {
  draftModifiers,
  draftSkinOption,
  isSkillRanks,
  type RaidBattleLoadout,
  type SkillRanks,
} from '#content/raid/draft/draft-loadout.ts';
import { isGearPage } from '#content/items/gear-pages.ts';
import { raidSpawn, raidTeamOfSlot } from '#content/raid/session/match-format.ts';
import { createCombatRoster } from '../../combat/combat-roster.ts';
import { heroDefinition, heroBattleStats } from '../../heroes/hero-catalog.ts';
import type { HeroStats } from '../../heroes/hero-definition.ts';
import type { HeroId } from '../../heroes/hero-id.ts';
import { authoredTicksAtRate } from '../../session/tick-time.ts';
import { RAID_HZ, RAID_RUN_LIMIT_X } from '../raid-rules.ts';

function battleLoadout(hero: HeroId, selected: RaidBattleLoadout | undefined): RaidBattleLoadout {
  if (!selected) return normalizeRaidRageLoadout(hero, selected);
  const ranks: SkillRanks | undefined = isSkillRanks(selected.ranks)
    ? [...selected.ranks]
    : undefined;
  const skin = draftSkinOption(hero, selected.skinOption);
  const gear = isGearPage(selected.gear) ? selected.gear : undefined;
  const { rank, rageBonus } = heroLoadoutFields[hero] ?? {};
  return {
    ...normalizeRaidRageLoadout(hero, {
      ...selected,
      ...(ranks && rank && { [rank.field]: ranks[rank.skill] }),
      ...(skin && rageBonus && { [rageBonus.field]: skin.effect === rageBonus.skinEffect }),
    }),
    ...(ranks && { ranks }),
    ...(gear && gear !== 'empty' && { gear }),
    ...(skin && { skinOption: skin.art }),
  };
}
export function createRaidRunnerRoster(
  hero: HeroId | readonly HeroId[],
  loadouts: readonly RaidBattleLoadout[],
  statOverrides?: Readonly<Partial<Record<number, Partial<HeroStats>>>>,
  tickRate = RAID_HZ,
) {
  const heroes =
    typeof hero === 'string'
      ? [
          hero,
          ...(['hammer', 'abyss', 'longshot', 'jade'] as const)
            .filter((id) => id !== hero)
            .slice(0, 3),
        ]
      : hero;
  return createCombatRoster(
    heroes.map((id, slot) => {
      const rageLoadout = battleLoadout(id, loadouts[slot]);
      const modifiers = draftModifiers(id, rageLoadout);
      const stats = { ...heroBattleStats(id, modifiers), ...statOverrides?.[slot] };
      stats.cooldown = authoredTicksAtRate(stats.cooldown, tickRate);
      return {
        hero: id,
        definition: heroDefinition(id),
        team: raidTeamOfSlot(slot),
        position: raidSpawn(slot),
        stats,
        runLimitX: RAID_RUN_LIMIT_X,
        rageLoadout,
        modifiers,
      };
    }),
    tickRate,
  );
}
