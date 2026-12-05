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
        center: '#030106',
        height: 1,
        ripplePerTick: 0.28,
        halo: { color: '#7a2fa6', pattern: 'halo', width: 1.3, widthRipple: 0.09, opacity: 0.3 },
      },
    },
    w: {
      // Original W: a black pit with a thin violet edge. It darkens the road instead of lighting it.
      fieldLight: {
        color: '#07030d',
        opacity: 0.9,
        pattern: 'void',
        roughness: 0.25,
        widthInRadii: 2,
        rimOpacity: 0.75,
        rimColor: '#8a4fe0',
      },
    },
    r: {
      vortex: {
        // A black hole: a lightless core, darkness that turns as it pulls, a violet edge.
        core: '#020104',
        rim: '#7a3ad6',
        rimSpread: 0.3,
        field: '#08040f',
        fieldPattern: 'void',
        fieldOpacity: 0.88,
        innerBoundary: '#cf89fa',
        outerBoundary: '#74469e',
        wisp: '#2a1740',
        wispCount: 7,
        cycleSeconds: 1.35,
      },
    },
    e: {
      // Original E: a black pool under Abyss, edged in violet.
      shockwave: {
        startScale: 0.3,
        expandTicks: 5,
        lifeTicks: 10,
        rings: [
          { radiusScale: 1, thickness: 0.07, height: 0.08, opacity: 0.85, color: '#8a4fe0' },
          { radiusScale: 0.78, thickness: 0.035, height: 0.08, opacity: 0.45, color: '#5b2aa8' },
        ],
      },
      phaseAura: {
        color: '#07030d',
        pattern: 'void',
        roughness: 0.5,
        opacity: 1,
        diameterInRadii: 2.3,
        rotationPerTick: 0.075,
      },
    },
  },
} as const satisfies HeroFxProfile;
