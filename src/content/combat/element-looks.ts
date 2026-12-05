import type { CombatElement } from '#game/combat/element.ts';
import type { ArrowColors, BurnFlameStyle } from './hero-fx/types.ts';

/**
 * How an element looks on an attack laid over with it: the colour of its shots, the palette of
 * arrows, and what burns on a target it leaves alight. A hero's own look stays for its plain
 * attacks; this replaces it only where an infusion changes the element.
 */
export interface ElementLook {
  /** The colour of a round shot, a basic projectile or a spark. */
  readonly color: string;
  /** The palette of an arrow-shooting hero's arrows. */
  readonly arrows: ArrowColors;
  /** What burns on a target this element leaves alight. Fire only. */
  readonly burn?: BurnFlameStyle;
}

export const elementLooks: Readonly<Record<CombatElement, ElementLook>> = {
  fire: {
    color: '#ff8a2a',
    arrows: {
      arrow: '#ffb347',
      trail: '#ff6a1a',
      basic: '#ffc875',
      ultimate: '#ffd36b',
      ultimateWake: '#ff7a1c',
      beam: '#ffe2a6',
      beamGlow: '#ff6100',
    },
    // Smaller tongues than Flare's own burn, the same warm light.
    burn: {
      ignition: { color: '#ffe3a0', pattern: 'glint', ticks: 6, width: [0.9, 1.9], opacity: 0.85 },
      ember: { color: '#ff6a1a', pattern: 'halo', diameter: 1.6, height: 0.9, opacity: 0.5 },
      tongues: {
        count: 4,
        cycleSeconds: 0.5,
        turnsPerSecond: 0.6,
        radius: 0.3,
        baseHeight: 0.55,
        lift: 0.6,
        width: [0.34, 0.7],
        height: [0.55, 1.1],
        tilt: 0.36,
        opacity: 0.86,
      },
    },
  },
  frost: {
    color: '#8fdcff',
    arrows: {
      arrow: '#bfeaff',
      trail: '#6cc8ff',
      basic: '#d6f2ff',
      ultimate: '#c8f0ff',
      ultimateWake: '#59b8ff',
      beam: '#e2f7ff',
      beamGlow: '#3aa4f0',
    },
  },
  lightning: {
    color: '#ffe95c',
    arrows: {
      arrow: '#fff38f',
      trail: '#ffd21f',
      basic: '#fff6b8',
      ultimate: '#fff4a3',
      ultimateWake: '#ffc400',
      beam: '#fffbe0',
      beamGlow: '#f0b400',
    },
  },
  poison: {
    color: '#9be24a',
    arrows: {
      arrow: '#b9f06a',
      trail: '#6fc22a',
      basic: '#d0f59a',
      ultimate: '#c3f37d',
      ultimateWake: '#5fae1e',
      beam: '#e0fbc0',
      beamGlow: '#4a9a14',
    },
  },
};
