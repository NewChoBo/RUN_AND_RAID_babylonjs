import { longshotFx } from './hero-fx/longshot.ts';
import type { CombatAttackVisual } from './attack-effects.ts';

export const attackColors: Record<CombatAttackVisual, string> = {
  physical: '#ffdeb0',
  magic: '#cd9aff',
  fire: '#ff7334',
  poison: '#aad942',
  ice: '#8ce6ff',
  lightning: '#a1baff',
  heal: '#8cf4ad',
  support: '#ffe09d',
};
export const longshotEffectColors = longshotFx.arrowColors;
