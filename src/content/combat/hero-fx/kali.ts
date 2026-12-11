import type { HeroFxProfile } from './types.ts';

export const kaliFx = {
  tint: '#be80f7',
  sprite: 'twirl_01',
  suppressDefaultDash: true,
  // Tapered low double cuts followed by one broader, pale finishing sweep.
  dashTrail: {
    height: 0.74,
    arcs: [
      { start: 0, ticks: 11, tilt: -0.3, radius: 1.35, color: '#542b74' },
      { start: 4, ticks: 12, tilt: 0.38, radius: 1.5, color: '#ad78cd' },
      { start: 9, ticks: 12, tilt: -0.24, radius: 1.65, color: '#542b74' },
      { start: 15, ticks: 13, tilt: 0.26, radius: 1.8, color: '#fff3ff' },
    ],
  },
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
      // Original Q: broad gold-white crescents whirl round Kali, several at once and well
      // beyond the blades, and thin lines burst from whoever is cut.
      slashArc: {
        color: '#fff2c4',
        echoColor: '#ffc86a',
        ticks: 10,
        reachInRadii: 1.15,
        sweep: 5.6,
        thickness: 0.75,
        tilt: 0.22,
        layers: 5,
        height: 1,
        opacity: 1,
      },
      strays: {
        count: 12,
        lifeTicks: 8,
        lengthInRadii: [0.3, 0.9],
        startInRadii: 0.7,
        driftInRadii: 0.5,
        lean: 0.3,
        twist: 0.5,
        breakChance: 0.3,
        rise: 0.5,
        width: 0.045,
        height: 0.6,
        opacity: 0.95,
      },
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
