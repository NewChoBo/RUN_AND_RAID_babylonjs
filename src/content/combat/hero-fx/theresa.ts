import type { HeroFxProfile } from './types.ts';
import { defaultDashRibbon } from '../dash-ribbon.ts';

export const theresaFx = {
  tint: '#f0d168',
  sprite: 'spark_05',
  particles: 'heavy',

  skills: {
    r: {
      groundPulse: {
        color: '#fff1bb',
        impactColor: '#ffe6a0',
        pattern: 'burst',
        startWidth: 0.45,
        expandTicks: 7,
        opacity: 0.85,
        reducedMotionOpacity: 0.72,
        column: {
          color: '#ffefc2',
          pattern: 'glint',
          opacity: 0.93,
          ticks: 10,
          width: 2.4,
          height: 6.2,
        },
        particles: {
          color: '#ffefa8',
          pattern: 'glint',
          opacity: 0.67,
          count: 5,
          lifeTicks: 17,
          width: 0.5,
          endWidth: 0.66,
          baseHeight: 0.32,
          lift: 1.7,
          rising: true,
          distance: [0.12, 0.4],
          variation: 0.3,
        },
      },
    },
    w: {
      dashRibbon: defaultDashRibbon,
    },
  },
} as const satisfies HeroFxProfile;
