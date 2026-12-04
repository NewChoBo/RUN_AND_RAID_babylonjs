import type { HeroFxProfile } from './types.ts';

export const kaikenFx = {
  tint: '#b9b4ff',
  sprite: 'twirl_01',
  suppressDefaultDash: true,
  basic: { weaponImpact: 'slash' },
  weaponTrail: {
    bones: ['Bip001 Prop1'],
    axis: 'z',
    innerFraction: 0.22,
    ink: 'steel',
    phases: ['spin'],
  },

  skills: {
    r: { suppressDefaultSpin: true, weaponImpact: 'slash' },
    q: { projectile: 'horizontal', weaponImpact: 'slash' },
    w: { projectile: 'upright', weaponImpact: 'slash' },

    e: {
      weaponImpact: 'slash',

      swordStroke: {
        name: 'Full Moon',
        ink: [
          [0, 0xffcb78, 0],
          [0.15, 0xffdb89, 0.42],
          [0.24, 0xffedbc, 0.14],
          [0.42, 0xffd888, 0.4],
          [0.7, 0xfff1d2, 0.94],
          [0.88, 0xfffcf3, 1],
          [1, 0xffe2a5, 0.16],
        ],
        tail: 5.5,
        window: [0, 13],
      },
      dashRibbon: {
        curve: 0.08,
        flare: -0.22,
        trailTicks: 8,
        maxLength: 3.2,
        edges: [
          [0, 0.96, 0.94, 0.91, 0],
          [0.08, 1, 0.97, 0.94, 0.44],
          [0.19, 1, 0.99, 0.97, 0.95],
          [0.225, 1, 0.97, 0.95, 0],
        ],
      },
    },
  },
} as const satisfies HeroFxProfile;
