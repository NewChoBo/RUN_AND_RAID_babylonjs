import { RAID_HZ } from '../raid-rules.ts';
import { heroSkillCooldown } from '#content/combat/hero-cooldowns.ts';
import type { RaidBattleLoadout } from '#content/raid/draft/draft-loadout.ts';
import type { HeroId } from '../../heroes/hero-id.ts';
import { heroSkill } from '../../heroes/hero-catalog.ts';
import type { Skill } from '../../combat/combat-state.ts';

export const raidSkillCooldown = (
  hero: HeroId,
  skill: Skill,
  loadout?: RaidBattleLoadout,
  tickRate = RAID_HZ,
) =>
  heroSkillCooldown(
    hero,
    skill,
    heroSkill(hero, skill).cooldownTicks,
    skill === 3 ? 1 : loadout?.ranks?.[skill],
    tickRate,
  );
