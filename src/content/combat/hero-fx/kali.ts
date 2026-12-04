import type { HeroFxProfile } from './types.ts';

export const kaliFx = {
  tint: '#be80f7',
  sprite: 'twirl_01',
  suppressDefaultDash: true,
  dashTrail: 'shadowBlades',
  basic: { weaponImpact: 'slash' },
  weaponTrail: {
    bones: ['Lswordbone', 'Rswordbone'],
    axis: 'x',
    innerFraction: 0.22,
    ink: 'sunlight',
    skills: [0],
  },

  skills: {
    r: { weaponImpact: 'slash' },
    q: {
      weaponImpact: 'slash',
      swordStroke: {
        name: 'Shadow Strike',
        ink: [
          [0, 0xb93c13, 0],
          [0.24, 0xf06415, 0.16],
          [0.43, 0xffaa2f, 0.72],
          [0.52, 0xffdc70, 0.96],
          [0.69, 0xff7716, 0.44],
          [0.78, 0xec5010, 0.13],
          [0.94, 0xffb749, 0.88],
          [1, 0xff8a23, 0],
        ],
        tail: 5.5,
        // The wake opens past the two short daggers after they pass.
        extension: 1.5,
        window: [6, 16],
      },
    },
  },
} as const satisfies HeroFxProfile;
