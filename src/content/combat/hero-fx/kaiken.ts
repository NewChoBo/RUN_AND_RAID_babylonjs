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
    // Original R (EaEP6Gz9U6U 2:25.14-2:28.01, docs/ORIGINAL.md): it all comes
    // out of Kaiken. A whitish light lies on the road out to about 4 m round his feet, rayed with
    // white spikes that start at his feet. On each hit, about every half second, white flares out
    // of the middle of his body with thin white streaks across the picture, and crescents curl
    // out of him, tight round his body first and open at the reach a frame later, every way,
    // steep and flat, from his knees to above his head. The light is gone a frame after the spin.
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
          // It spreads out from his feet, faster than a frame of the recording.
          startScale: 0.15,
          growTicks: 3,
          fadeTicks: 4,
        },
        // The streaks out of his body are white (#fffdfe at their brightest), not the orange
        // rays that stand on whoever is hit.
        flash: {
          color: '#ffffff',
          height: 1,
          core: {
            color: '#ffffff',
            pattern: 'glint',
            opacity: 0.9,
            width: [0.9, 2.4],
            stretch: 1,
            ticks: 4,
          },
          // All round him: the streaks leave his body every way.
          spray: {
            form: 'streak',
            count: 10,
            lifeTicks: 7,
            spread: Math.PI,
            strays: 0,
            length: [0.8, 2.4],
            width: 0.035,
            start: 0.3,
            reach: 1.2,
            fall: 0,
            bend: 0.25,
            breakChance: 0.36,
            opacity: 0.9,
          },
        },
        slashes: {
          slashArc: {
            color: '#ffffff',
            echoColor: '#e6ebf5',
            ticks: 10,
            reachInRadii: 1,
            sweep: 2.4,
            thickness: 0.3,
            // A thin hot line in a soft halo, not a band.
            core: 0.35,
            tilt: 0,
            layers: 2,
            height: 0,
            opacity: 0.85,
          },
          // Few enough that each cut still reads as its own stroke.
          perBeat: 4,
          // The cuts sweep the whole field, out to its rim, not about his knees.
          reachInRadii: [0.75, 1],
          fromInReach: 0.3,
          height: [0.3, 2],
          tilt: 1.2,
          sweep: [2.4, 3.6],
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
