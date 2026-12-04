import { sacrificeRadius } from '#game/heroes/abyss/tuning.ts';
import type { HeroFxProfile } from './types.ts';

export const abyssFx = {
  tint: '#b685ff',
  sprite: 'twirl_01',
  particles: 'vortex',
  attachment: {
    kind: 'rangeRing',
    name: 'Abyss sacrifice radius',
    color: '#cc9aed',
    opacity: 0.65,
    radius: sacrificeRadius,
  },

  skills: {
    q: {
      projectile: 'orb',

      contactLight: {
        color: '#e854bd',
        pattern: 'status-spread',
        roughness: 0.5,
        opacity: 0.9,
        ticks: 8,
        width: [1.1, 2.2],
      },
      orbFlight: {
        name: 'Abyss dark orb',
        size: { x: 0.72, y: 0.72, z: 0.72 },
        rim: '#9e57cc',
        center: '#160c22',
        height: 1,
        ripplePerTick: 0.28,
        halo: { color: '#9a43bb', pattern: 'halo', width: 1.48, widthRipple: 0.09, opacity: 0.48 },
      },
    },
    w: {
      fieldLight: {
        color: '#58417a',
        opacity: 0.53,
        pattern: 'mist',
        roughness: 0.25,
        widthInRadii: 1.88,
        rimOpacity: 0.29,
      },
    },
    r: {
      vortex: {
        core: '#1b0d2a',
        rim: '#a55cf0',
        field: '#49226b',
        innerBoundary: '#cf89fa',
        outerBoundary: '#74469e',
        wisp: '#9163bb',
        wispCount: 7,
        cycleSeconds: 1.35,
      },
    },
    e: {
      phaseAura: {
        color: '#38244f',
        pattern: 'mist',
        roughness: 0.5,
        opacity: 0.83,
        diameterInRadii: 2,
        rotationPerTick: 0.075,
      },
    },
  },
} as const satisfies HeroFxProfile;
