import { attackTiming } from '../attack-timing.ts';
import type { HeroFxProfile } from './types.ts';

export const hammerFx = {
  tint: '#ffac51',
  sprite: 'scorch_01',
  particles: 'heavy',
  basic: { weaponImpact: 'blunt' },
  weaponTrail: {
    bones: ['wp_bn'],
    axis: 'x',
    innerFraction: 0.7,
    ink: 'sunlight',
    skills: [0],
    spinSkill: 2,
    // In the 2:29–2:31 LawSon sequence a broad ivory sweep leads two finer translucent gold bands.
    spinTrail: {
      bands: [
        { radius: 1, height: 0, width: 0.56, rise: 0.44, lag: 0, opacity: 1 },
        { radius: 0.75, height: -0.58, width: 0.28, rise: 0.21, lag: 0.36, opacity: 0.8 },
        { radius: 0.58, height: -0.86, width: 0.2, rise: 0.12, lag: 0.68, opacity: 0.6 },
      ],
      ticks: 6,
      sweepLimit: 1.8 * Math.PI,
      across: [
        [1, 0.67, 0.22, 0.24],
        [1, 0.97, 0.78, 1],
        [1, 0.88, 0.46, 0.79],
      ],
      // One and a half turns of the mask per turn, shifted per band so they do not line up.
      brushTurns: 1.5,
      brushShift: 0.37,
    },
    // Hammer's whirl carries the hammer from his right round behind him to his left.
    spinTurn: -1,
  },

  skills: {
    e: {
      suppressDefaultSpin: true,
      weaponImpact: 'blunt',
      areaImpactRim: { color: '#ffe5a3', opacity: 0.88, seconds: 0.18 },
    },

    // Landing: white-gold rim on the landing point, pale inner light and short upright lights
    // on the rim. The thick rim goes out first, so the edge reads as thinning while it spreads.
    w: {
      weaponImpact: 'blunt',

      groundPulse: {
        color: '#ffe6a3',
        impactColor: '#fff3cf',
        pattern: 'burst',
        roughness: 0.3,
        castSeconds: 0.8,
        // Original W: the ring reaches the hit radius in two frames (160 ms) and the light under
        // it lasts about 0.35 s.
        lightTicks: 11,
        startWidth: 0.36,
        expandTicks: 5,
        easeOut: true,
        opacity: 0.8,
        reducedMotionOpacity: 0.5,
        flash: {
          color: '#fff7dc',
          pattern: 'halo',
          opacity: 0.95,
          ticks: 4,
          width: [1.7, 3.1],
          height: 0.3,
        },
        rings: [
          {
            radiusScale: 1,
            thickness: 0.1,
            height: 0.07,
            rise: 0,
            opacity: 0.72,
            color: '#ffdd8a',
            fadeTicks: 11,
          },
          {
            radiusScale: 1,
            thickness: 0.032,
            height: 0.09,
            rise: 0,
            opacity: 1,
            color: '#fff8e4',
            fadeTicks: 17,
          },
        ],
        rimStreaks: {
          color: '#ffd678',
          pattern: 'halo',
          opacity: 0.85,
          count: 11,
          lifeTicks: 10,
          width: 0.3,
          height: 1.6,
          radiusScale: 1,
        },
        particles: {
          count: 6,
          lifeTicks: 9,
          color: '#ffe8b0',
          pattern: 'glint',
          opacity: 0.55,
          roughness: 0.5,
          width: 0.3,
          endWidth: 0.4,
          baseHeight: 0.1,
          lift: 0.45,
          distance: [0.45, 0.95],
          variation: 0.3,
        },
        cracks: {
          color: '#1e1712',
          opacity: 0.78,
          radiusScale: 0.55,
          delayTicks: 4,
          fadeTicks: 10,
        },
      },
    },

    // Contact: blue-white flash under the hammer, then a ring that spreads to the hit radius.
    // Its white core goes out before the blue edge, and the cracks stay where the hammer landed.
    q: {
      weaponImpact: 'blunt',

      groundPulse: {
        color: '#78aef0',
        impactColor: '#dcefff',
        pattern: 'burst',
        roughness: 0.35,
        castSeconds: 0.8,
        lightTicks: 8,
        startWidth: 0.3,
        expandTicks: 5,
        easeOut: true,
        opacity: 0.65,
        reducedMotionOpacity: 0.5,
        flash: {
          color: '#eef7ff',
          pattern: 'glint',
          opacity: 0.95,
          ticks: 4,
          width: [1.4, 2.6],
          height: 0.45,
        },
        rings: [
          {
            radiusScale: 1,
            thickness: 0.12,
            height: 0.07,
            rise: 0,
            opacity: 0.5,
            color: '#5e9ff2',
            fadeTicks: 24,
          },
          {
            radiusScale: 1,
            thickness: 0.04,
            height: 0.09,
            rise: 0,
            opacity: 1,
            color: '#f3f9ff',
            fadeTicks: 10,
          },
        ],
        particles: {
          count: 5,
          lifeTicks: 8,
          color: '#cfe9f8',
          pattern: 'glint',
          opacity: 0.65,
          roughness: 0.75,
          width: 0.3,
          endWidth: 0.5,
          baseHeight: 0.09,
          lift: 0.28,
          distance: [0.24, 0.93],
          variation: 0.34,
        },
        cracks: {
          color: '#1a1716',
          opacity: 0.8,
          radiusScale: 0.7,
          delayTicks: 4,
          fadeTicks: 10,
        },
      },
    },
    r: {
      shotDraw: {
        block: {
          color: '#ffd17a',
          size: { x: 0.45, y: 0.22, z: 0.29 },
          spinPerTick: attackTiming.hammer.throwSpinPerTick,
        },
      },
      weaponImpact: 'blunt',

      hammerImpact: {
        shellColor: '#ffdc8b',
        flashColor: '#fff5c3',
        ringColor: '#ffe3a3',
        shellSeconds: 0.32,
        flashSeconds: 0.13,
        groundSeconds: 0.58,
        shellRadiusScale: [0.24, 0.53],
        // 0.58 s: the wave runs out for its whole life, at full strength for the first third.
        ground: {
          startScale: 0.33,
          expandTicks: 17.4,
          lifeTicks: 17.4,
          rings: [
            { radiusScale: 1, height: 0.1, opacity: 0.94 },
            { radiusScale: 0.68, height: 0.1, opacity: 0.51 },
          ],
        },
        shellBands: [
          { scale: 0.94, lift: -0.17, pitch: 0.18, roll: -0.13 },
          { scale: 0.81, lift: -0.34, pitch: -0.24, roll: 0.16 },
          { scale: 0.86, lift: 0.25, pitch: 0.25, roll: 0.12 },
        ],
      },
    },
  },
} as const satisfies HeroFxProfile;
