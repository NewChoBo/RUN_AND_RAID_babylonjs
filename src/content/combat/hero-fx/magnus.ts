import type { HeroFxProfile } from './types.ts';
import { defaultDashRibbon } from './dash-ribbon.ts';

export const magnusFx = {
  tint: '#eab251',
  sprite: 'scorch_01',
  particles: 'heavy',

  skills: {
    q: {
      periodicContactLight: {
        color: '#ffdda0',
        pattern: 'glint',
        opacity: 0.82,
        ticks: 5,
        width: [1.25, 0.72],
      },
      dashRibbon: defaultDashRibbon,
    },
  },
} as const satisfies HeroFxProfile;
