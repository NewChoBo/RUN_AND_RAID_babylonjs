import { defineHero } from '../hero-definition.ts';
import { Frostbite } from './frostbite.ts';
import { frozeSkills } from './skills.ts';
import { frozeTuning } from './tuning.ts';

export const froze = defineHero('froze', {
  stats: frozeTuning.stats,
  create: () => new Frostbite(),
  skills: frozeSkills,
});
