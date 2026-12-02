import { stats } from './tuning.ts';
import { defineHero } from '../../raid/heroes/hero-definition.ts';
import { bolt, field, sweep } from '../../raid/skills/skill-effects.ts';
import { slow } from '../../raid/combat/raid-control.ts';
export const rime = defineHero(stats, () => ({}), [
  sweep({ powerScale: 2, control: [slow(45)] }),
  bolt({ powerScale: 3, control: [slow(30)] }),
  field(),
  bolt({ powerScale: 7, control: [slow(90)] }),
]);
