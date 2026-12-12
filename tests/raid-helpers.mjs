import { readRaidCommand } from '../src/game/raid/session/raid-command.ts';
import { applyRaidCommand } from '../src/game/raid/session/raid-feature.ts';
import { heroSkill } from '../src/game/heroes/hero-catalog.ts';
import { RAID_HZ } from '../src/game/raid/raid-rules.ts';
import { heroSkillCooldown } from '../src/content/combat/hero-cooldowns.ts';

/** Reads an order as a raid round does and applies it: false when it is malformed or refused. */
export function raidOrders(match) {
  return (slot, action, payload) => {
    const command = readRaidCommand(action, payload, match.combatants.length);
    return !!command && applyRaidCommand(match, slot, command);
  };
}

/** A skill's cooldown in raid ticks, as the combat match starts it (the ultimate has one rank). */
export const raidSkillCooldown = (hero, skill, loadout, tickRate = RAID_HZ) =>
  heroSkillCooldown(
    hero,
    skill,
    heroSkill(hero, skill).cooldownTicks,
    skill === 3 ? 1 : loadout?.ranks?.[skill],
    tickRate,
  );
