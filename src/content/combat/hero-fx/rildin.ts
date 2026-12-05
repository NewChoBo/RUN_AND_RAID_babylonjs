import type { HeroFxProfile } from './types.ts';
import { defaultDashRibbon } from './dash-ribbon.ts';
import { bladeGuard } from './guard-mark.ts';

export const rildinFx = {
  tint: '#ffd575',
  sprite: 'spark_05',
  basic: { weaponImpact: 'slash' },
  // He blocks with the sword; no shell stands around him.
  guard: bladeGuard,
  weaponTrail: {
    bones: ['Bip001 Prop1'],
    axis: 'z',
    innerFraction: 0.22,
    ink: 'steel',
    skills: [0],
  },

  unboundBlade: {
    extension: 1.55,
    tipWidth: 0.006,
    pulsePerTick: 0.65,
    layers: [
      { name: 'halo', width: 0.2, color: '#ffbc58', opacity: 0.28, pulse: 0.08 },
      { name: 'edge', width: 0.11, color: '#fff2bd', opacity: 0.96, pulse: 0 },
    ],
  },
  empoweredStroke: {
    name: 'Unbound Sword',
    ink: [
      [0, 0xffde93, 0],
      [0.32, 0xffd370, 0.1],
      [0.6, 0xffe293, 0.28],
      [0.8, 0xffefae, 0.14],
      [0.94, 0xfff6c2, 0.92],
      [1, 0xffefad, 0.12],
    ],
    tail: 3.5,
    extension: 0.85,
  },
  skills: {
    q: { weaponImpact: 'slash' },
    w: { weaponImpact: 'slash' },

    e: {
      dashRibbon: defaultDashRibbon,
    },
  },
} as const satisfies HeroFxProfile;
