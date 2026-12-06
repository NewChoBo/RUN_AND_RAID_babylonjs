import { stats } from './tuning.ts';
import { defineHero } from '../hero-definition.ts';
import { bolt, field, sweep } from '../../combat/skills/skill-effects.ts';
import type { HeroEvents } from '../hero-definition.ts';
import { authoredCombatHz } from '../../session/tick-time.ts';
import { stagger } from '../../combat/crowd-control.ts';
const armor: HeroEvents = {
  onCast(combat, skill) {
    if (skill === 0) combat.self.shield = Math.max(combat.self.shield, 2 * authoredCombatHz);
  },
  onDamageDealt(combat, hit) {
    if (hit.skill === 3) combat.self.shield = Math.max(combat.self.shield, 3 * authoredCombatHz);
  },
};
export const bastion = defineHero('bastion', {
  stats,
  create: () => armor,
  skills: [
    sweep({ powerScale: 2, control: [stagger(12)] }),
    bolt({ powerScale: 3 }),
    field(),
    bolt({ powerScale: 7 }),
  ],
});
