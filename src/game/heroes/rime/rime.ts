import { stats } from './tuning.ts';
import { defineHero } from '../hero-definition.ts';
import { bolt, field, sweep } from '../../combat/skills/skill-effects.ts';
import { slow } from '../../combat/crowd-control.ts';
export const rime = defineHero('rime', {
  stats,
  create: () => ({}),
  skills: [
    sweep({ powerScale: 2, control: [slow(45)] }),
    bolt({ powerScale: 3, control: [slow(30)] }),
    field(),
    bolt({ powerScale: 7, control: [slow(90)] }),
  ],
});
