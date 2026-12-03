import type { HeroId } from '#game/heroes/hero-id.ts';
import type { CombatAction } from '#game/combat/combat-state.ts';

// Stops run from the hilt side of the swept blade to its tip.
type InkStop = readonly [position: number, rgb: number, opacity: number];
export interface SwordStroke {
  readonly name: string;
  readonly ink: readonly InkStop[];
  readonly tail: number;
  readonly extension?: number;
  readonly window?: readonly [start: number, end: number];
}

// At 1:31.9 Kali's orange sweep has a bright cutting band and a finer parallel rim.
const shadowStrike: SwordStroke = {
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
};
// Full Moon's dash ends before its broad ivory crescent (1:18.5–1:18.9).
const fullMoon: SwordStroke = {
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
};
// Rildin's extended gold blade leaves a translucent trailing stroke at 2:56.3.
const unboundSword: SwordStroke = {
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
};

export function swordStroke(hero: HeroId, skill: CombatAction['skill'], empowered: boolean) {
  if (hero === 'kali' && skill === 0) return shadowStrike;
  if (hero === 'kaiken' && skill === 2) return fullMoon;
  if (hero === 'rildin' && empowered) return unboundSword;
}

export const unboundBladeStyle = {
  extension: 1.55,
  tipWidth: 0.006,
  pulsePerTick: 0.65,
  layers: [
    { name: 'halo', width: 0.2, color: '#ffbc58', opacity: 0.28, pulse: 0.08 },
    { name: 'edge', width: 0.11, color: '#fff2bd', opacity: 0.96, pulse: 0 },
  ],
} as const;
