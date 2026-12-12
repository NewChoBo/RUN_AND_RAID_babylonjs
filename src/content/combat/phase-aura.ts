import type { PhaseAuraStyle } from './hero-fx/types.ts';

/** The shapes of phase aura. */
export type PhaseAuraKind = 'void';

/** The mist a skill lays under a phased combatant, by shape. */
export const phaseAuras = {
  /** A turning pool of darkness, wider than the area the skill hits. */
  void: {
    color: '#07030d',
    pattern: 'void',
    roughness: 0.5,
    opacity: 1,
    diameterInRadii: 2.3,
    rotationPerTick: 0.075,
  },
} as const satisfies Readonly<Record<PhaseAuraKind, PhaseAuraStyle>>;
