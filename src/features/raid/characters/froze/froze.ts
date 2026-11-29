import { defineHero } from '../../../../game/raid/heroes/hero-definition.ts';
import { Frostbite } from './frostbite.ts';
import { frozeSkills } from './skills.ts';
import { frozeTuning } from './tuning.ts';

export const froze = defineHero(frozeTuning.stats, () => new Frostbite(), frozeSkills);
