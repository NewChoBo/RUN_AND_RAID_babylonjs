import type { HeroFxProfile } from './types.ts';

export const jadeFx = {
  tint: '#6affc1',
  sprite: 'magic_01',
  particles: 'spiral',
  wardOrb: { color: '#8aeaff', diameter: 0.31, height: 2 },

  basic: {
    projectileColor: '#b9e9ff',
  },
  skills: {
    e: {
      linkEndpoint: {
        color: '#abcfff',
        pattern: 'glint',
        opacity: 0.76,
        ticks: 8,
        width: [0.86, 0.52],
      },
    },
  },
} as const satisfies HeroFxProfile;
