import { magneticBarrier } from '../barrier-styles.ts';
import type { HeroFxProfile } from './types.ts';
import { defaultDashRibbon } from '../dash-ribbon.ts';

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
    // The magnetic field and the shield of battle mode are the same plated shell.
    w: { barrier: magneticBarrier },
    r: { barrier: magneticBarrier },
  },
} as const satisfies HeroFxProfile;
