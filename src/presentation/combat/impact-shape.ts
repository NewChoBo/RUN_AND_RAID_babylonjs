import type { CombatAttackVisual } from '#content/combat/attack-effects.ts';

export const impactBurstDuration = (kind: CombatAttackVisual) =>
  kind === 'physical' || kind === 'lightning' ? 7 : 12;

function fragments(kind: 'physical' | 'ice' | 'poison') {
  const count = kind === 'poison' ? 4 : 5;
  return Array.from({ length: count }, (_, i) => ({
    angle: (2 * Math.PI * i) / count + 0.27,
    width: kind === 'physical' ? 0.047 + 0.009 * (i % 3) : 0.095,
    height: kind === 'physical' ? 0.23 + 0.085 * (i % 3) : 0.22,
  }));
}

const fragmentShapes = {
  physical: fragments('physical'),
  ice: fragments('ice'),
  poison: fragments('poison'),
};

export const impactFragments = (kind: keyof typeof fragmentShapes) => fragmentShapes[kind];
