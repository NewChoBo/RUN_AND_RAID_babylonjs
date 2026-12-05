import type { HeroFxProfile } from './types.ts';

export const flareFx = {
  tint: '#ff7544',
  sprite: 'scorch_01',
  particles: 'vortex',
  basic: {
    projectileColor: '#fff0be',
    projectileSize: { x: 0.14, y: 0.14, z: 0.48 },
    flightLight: { color: '#ffda89', pattern: 'halo', width: 0.72, opacity: 0.74 },
    flightWake: {
      color: '#ffc468',
      pattern: 'halo',
      length: 1.3,
      width: 0.47,
      opacity: 0.74,
      segments: 5,
    },
    contactLight: {
      contactOnly: true,
      offsetTowardSource: 0.54,
      color: '#ffbb57',
      pattern: 'glint',
      ticks: 6,
      width: [0.62, 1.03],
      opacity: 0.86,
    },
  },
  burn: {
    ignition: {
      color: '#fff1af',
      pattern: 'glint',
      ticks: 7,
      width: [1.3, 2.9],
      opacity: 0.93,
    },
    ember: { color: '#ff601c', pattern: 'halo', diameter: 2.2, height: 0.94, opacity: 0.56 },
    tongues: {
      count: 5,
      cycleSeconds: 0.54,
      turnsPerSecond: 0.56,
      radius: 0.38,
      baseHeight: 0.53,
      lift: 0.75,
      width: [0.44, 0.9],
      height: [0.73, 1.46],
      tilt: 0.38,
      opacity: 0.9,
    },
  },

  skills: {
    r: {
      firePillar: {
        seconds: 0.93,
        riseSeconds: 0.13,
        // Original 3:28.6-3:30.4: a gold ring waits, then a fire wall rises on that ring with a
        // see-through middle. The rim flares on the damage tick and the central flames stay thin.
        warning: { color: '#ffda80', opacity: 0.82, pulse: 0.3 },
        strikeRim: { opacity: 1, seconds: 0.2 },
        flameOpacity: 0.62,
        curtain: { count: 16, radiusScale: 0.98, width: 2.1, height: [3.6, 6.2], opacity: 0.78 },
        glow: { color: '#ff9d30', pattern: 'fire-rim', opacity: 0.85, warningOpacity: 0.32 },
        core: { color: '#ffe08c', pattern: 'haze', opacity: 0.75, width: 1.65 },
        flames: [
          { offset: [0, 0], height: 8.6, width: 3.8 },
          { offset: [-0.3, -0.22], height: 7.25, width: 3.2 },
          { offset: [0.34, -0.18], height: 6.4, width: 2.8 },
          { offset: [0.2, 0.36], height: 7.7, width: 3.1 },
          { offset: [-0.35, 0.31], height: 6.65, width: 2.9 },
          { offset: [0.09, -0.38], height: 6, width: 2.8 },
        ],
        ribbon: {
          colors: ['#ffdb70', '#ff8b34', '#ffe4a1'],
          turns: 0.86,
          spin: 4.8,
          radiusScale: 0.72,
          height: 8.1,
          width: 0.54,
          opacity: 0.83,
        },
        debris: {
          color: '#36221d',
          count: 8,
          delaySeconds: 0.27,
          height: 6.2,
          radiusScale: 0.62,
          size: 0.4,
        },
      },
    },
    e: {
      // Original E: after the cast, bands of fire wind around Flare for a third of a second
      // and more, two or three at once, each leaning its own way.
      castAura: {
        color: '#ffa23a',
        ticks: 16,
        ribbons: 3,
        radius: 0.95,
        height: [0.45, 1.45],
        arc: 2.6,
        turns: 1.25,
        tilt: 0.5,
        width: 0.16,
        opacity: 0.9,
      },
      periodicContactLight: {
        color: '#ffad50',
        pattern: 'glint',
        ticks: 5,
        width: [0.96, 1.86],
        opacity: 0.65,
      },
    },
    w: {
      groundPulse: {
        color: '#ff9b30',
        impactColor: '#ffc15f',
        pattern: 'fire-rim',
        roughness: 0.45,
        castSeconds: 0.8,
        // Original W: it begins as a bright light and small rings on Flare (+0.14 s) and has
        // grown to its full size by +0.21 s. It burns at full strength for about 0.3 s and is
        // gone by the +0.67 s frame.
        lightTicks: 20,
        holdTicks: 9,
        startWidth: 0.12,
        expandTicks: 4,
        easeOut: true,
        flash: {
          color: '#fff0b4',
          pattern: 'halo',
          opacity: 0.95,
          ticks: 5,
          width: [1.5, 3.6],
          height: 1.1,
        },
        opacity: 0.82,
        reducedMotionOpacity: 0.68,
        // Original +0.14 s: the first rings turn around Flare's chest, not on the ground. They
        // come down to the ground as they spread.
        rings: [
          {
            radiusScale: 1,
            thickness: 0.026,
            height: 0.08,
            rise: 0,
            startHeight: 1.1,
            opacity: 0.78,
          },
          { radiusScale: 0.88, height: 0.11, rise: 0, startHeight: 0.8, opacity: 0.36 },
        ],
        dome: {
          color: '#ffd26d',
          // The outline stands on the burning band of the fire-rim light, just inside the radius.
          // Original W: a full half sphere, as high as it is wide. Its apex stands 0.87 of its
          // half-width above its base on screen, which is a dome of that height seen from 30°.
          lifeTicks: 18,
          radiusScale: 0.94,
          heightScale: 0.94,
          opacity: 0.4,
        },
        particles: {
          count: 6,
          lifeTicks: 13,
          color: '#ffc876',
          pattern: 'glint',
          opacity: 0.72,
          roughness: 0.5,
          width: 0.4,
          endWidth: 0.45,
          baseHeight: 0.14,
          lift: 0.74,
          distance: [0.22, 0.82],
          variation: 0.28,
        },
      },
    },
    q: {
      projectile: 'fireball',
      chargeWind: {
        coreColor: '#ffc562',
        coreHeight: 1.12,
        coreOffset: 0.72,
        coreWidth: [0.25, 0.85],
        coreStartsAt: 0.55,
      },
      releaseLight: {
        color: '#ffb64a',
        pattern: 'glint',
        ticks: 4,
        width: [0.85, 1.8],
        opacity: 0.82,
      },
      orbFlight: {
        name: 'Flare fireball',
        size: { x: 0.65, y: 0.65, z: 0.85 },
        rim: '#ff6622',
        center: '#ffe99e',
        height: 1,
        ripplePerTick: 0.28,
        halo: { color: '#ff751f', pattern: 'halo', width: 1.7, widthRipple: 0.09, opacity: 0.82 },
        wake: {
          color: '#ff751f',
          pattern: 'haze',
          width: 1.36,
          widthRipple: 0.1,
          length: 2.8,
          opacity: 0.72,
          bend: 0.17,
          rise: 0.13,
          fadeInDistance: 0.45,
          segments: 4,
        },
      },
      areaFlames: {
        seconds: 0.4,
        riseSeconds: 0.08,
        rim: { color: '#ff9a36', opacity: 0.4 },
        flames: [
          { offset: [0, 0], width: 1.75, height: 3.4 },
          { offset: [-0.35, -0.22], width: 1.3, height: 2.6 },
          { offset: [0.37, 0.14], width: 1.42, height: 2.9 },
          { offset: [0.11, -0.42], width: 1.1, height: 2.2 },
          { offset: [-0.13, 0.42], width: 1.24, height: 2.5 },
        ],
      },
    },
  },
} as const satisfies HeroFxProfile;
