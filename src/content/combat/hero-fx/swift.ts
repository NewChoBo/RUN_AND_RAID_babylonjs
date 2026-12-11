import { crossedBladeWave } from '../blade-wave.ts';
import type { HeroFxProfile } from './types.ts';

export const swiftFx = {
  tint: '#88edff',
  sprite: 'spark_05',
  quarryMark: { color: '#ff49e7', core: '#ffddfb', width: 0.8, height: 1.25, coreWidth: 0.18 },
  basic: { weaponImpact: 'slash' },
  weaponTrail: {
    bones: ['Bip001 Prop1'],
    axis: 'z',
    innerFraction: 0.22,
    ink: 'steel',
    skills: [1],
  },
  ownTrackingDagger: true,

  skills: {
    q: { bladeWave: crossedBladeWave, weaponImpact: 'slash' },
    e: { weaponImpact: 'slash' },

    r: {
      weaponImpact: 'slash',

      contactLight: {
        color: '#edfaff',
        pattern: 'glint',
        opacity: 0.98,
        ticks: 5,
        width: [2.6, 1.5],
        rotation: Math.PI / 4,
      },
    },
    w: {
      weaponImpact: 'slash',

      dashRibbon: {
        curve: 0.39,
        flare: 0.42,
        trailTicks: 4.5,
        maxLength: 2.8,
        edges: [
          [0, 0.18, 0.48, 0.86, 0],
          [0.17, 0.13, 0.51, 0.96, 0.28],
          [0.4, 0.37, 0.74, 1, 0.64],
          [0.45, 0.9, 0.98, 1, 0.96],
          [0.5, 0.59, 0.84, 1, 0],
        ],
      },
    },
  },
} as const satisfies HeroFxProfile;
