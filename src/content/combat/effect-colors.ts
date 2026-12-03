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
export const longshotEffectColors = {
  arrow: '#c9ff91',
  trail: '#76eb42',
  basic: '#c3b396',
  ultimate: '#a1fd54',
  ultimateWake: '#68ff1c',
  beam: '#c1ff88',
  beamGlow: '#41c71a',
} as const;
