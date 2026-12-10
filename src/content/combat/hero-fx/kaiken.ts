import { crescentBladeWave, fangBladeWave } from '../blade-wave.ts';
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
    // Original R (EaEP6Gz9U6U 2:25.14-2:28.01, docs/restoration/ATTACK-EFFECTS.md): a whitish
    // light lies on the road out to about 4 m round Kaiken, rayed with white spikes, and follows
    // him. White crescents are scribbled round him every way, steep and flat, from his knees to
    // above his head; a bright burst of them comes about every half second, with each hit. The
    // light is there in the first frame and gone a frame after the spin.
    r: {
      suppressDefaultSpin: true,
      weaponImpact: 'slash',
      // The cuts of the spin are its own: no single arc at the cast.
      slashArc: false,
      spinField: {
        ground: {
          // Inside the light the road is lifted by about the same amount in each channel.
          color: '#f2f0f2',
          pattern: 'burst',
          opacity: 0.6,
          roughness: 0.5,
          startScale: 0.6,
          growTicks: 3,
          fadeTicks: 4,
        },
        slashes: {
          slashArc: {
            color: '#ffffff',
            echoColor: '#e6ebf5',
            ticks: 10,
            reachInRadii: 1,
            sweep: 2.4,
            thickness: 0.42,
            tilt: 0,
            layers: 2,
            height: 0,
            opacity: 0.85,
          },
          perBeat: 6,
          reachInRadii: [0.45, 1],
          height: [0.3, 2],
          tilt: 1.2,
          sweep: [1.6, 3.2],
          spread: 0.6,
        },
      },
    },
    // Q skims the air sideways. W sends three upright crescents through the road.
    q: {
      bladeWave: {
        ...crescentBladeWave,
        depth: 0.48,
        bodyColor: '#ffffff',
        wake: { length: 1.05, color: '#bfd6ff', opacity: 0.55 },
        glow: { color: '#ffffff', opacity: 0.16, reach: 0.2 },
      },
      weaponImpact: 'slash',
    },
    w: {
      bladeWave: {
        ...fangBladeWave,
        form: 'buriedCrescent',
        height: 0.76,
        halfSpan: 2.85,
        growth: { distance: 4, endScale: 1.3 },
        depth: 0.74,
        thickness: 1.02,
        bodyColor: '#ffffff',
        opacity: 0.82,
        glow: { color: '#ffffff', opacity: 0.14, reach: 0.2 },
        lines: { count: 4, lifeTicks: 4, length: [1.2, 2.8], width: 0.021, opacity: 0.7 },
      },
      weaponImpact: 'slash',
    },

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
      // Original E: a long white streak, several metres of it, stands behind Kaiken for the
      // whole dash, with finer lines beside it.
      dashWake: {
        color: '#f6fbff',
        streak: { seconds: 0.2, maxLength: 5, width: 0.08, height: 0.95, opacity: 0.6 },
        lines: {
          count: 9,
          lifeTicks: 4,
          length: [1, 3.2],
          spread: 0.65,
          height: [0.25, 1.7],
          width: 0.026,
          opacity: 0.85,
        },
      },
      // Original E, the finishing turn: a broad white crescent swings almost the whole way
      // round Kaiken and stands for a quarter of a second, with more behind it.
      slashArc: {
        color: '#ffffff',
        echoColor: '#cfe6ff',
        ticks: 10,
        reachInRadii: 1,
        sweep: 5.6,
        thickness: 0.8,
        tilt: 0.14,
        layers: 5,
        height: 1,
        opacity: 1,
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
