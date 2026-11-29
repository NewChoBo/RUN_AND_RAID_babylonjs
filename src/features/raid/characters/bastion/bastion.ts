import { stats } from './tuning.ts';
import { defineHero } from '../../../../game/raid/heroes/hero-definition.ts';
import { bolt, field, sweep } from '../../../../game/raid/skills/skill-effects.ts';
import type { HeroEvents } from '../../../../game/raid/heroes/hero-definition.ts';
import { RAID_HZ } from '../../../../game/raid/raid-rules.ts';
import { stagger } from '../../../../game/raid/combat/raid-control.ts';
const armor: HeroEvents = {
  onCast(combat, skill) {
    if (skill === 0) combat.self.shield = Math.max(combat.self.shield, 2 * RAID_HZ);
  },
  onDamageDealt(combat, hit) {
    if (hit.skill === 3) combat.self.shield = Math.max(combat.self.shield, 3 * RAID_HZ);
  },
};
export const bastion = defineHero(stats, () => armor, [
  sweep({ powerScale: 2, control: [stagger(12)] }),
  bolt({ powerScale: 3 }),
  field(),
  bolt({ powerScale: 7 }),
]);
