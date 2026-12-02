import type { HeroStats } from '#game/heroes/hero-definition.ts';
import type { RaidEquipmentModifiers } from '../draft/equipment.ts';

export function raidAdjustedBasicStats(
  base: Pick<HeroStats, 'hp' | 'basicAttack' | 'cooldown' | 'reach'>,
  modifiers: RaidEquipmentModifiers,
) {
  return {
    hp: base.hp + (modifiers.hp ?? 0),
    basicAttack: base.basicAttack + (modifiers.basicAttack ?? 0),
    cooldown: Math.round(base.cooldown / (1 + (modifiers.basicSpeedPercent ?? 0) / 100)),
    reach: base.reach,
  };
}
