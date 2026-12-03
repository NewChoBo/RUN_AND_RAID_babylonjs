import type { CombatAttackVisual } from '#content/combat/attack-effects.ts';

import type { LightStyle } from '#engine-interface/fx.ts';
import { combatImpactFeedback } from '#content/combat/impact-feedback.ts';
import { attackColors } from '#content/combat/effect-colors.ts';
import type { HealthChange } from '#game/combat/combat-state.ts';
import type { ImpactOutcome } from '#game/combat/pawn-feedback.ts';

export const impactBurstDuration = (kind: CombatAttackVisual) =>
  kind === 'physical' || kind === 'lightning' ? 7 : 12;

export function impactGlintStyle(
  hit: Pick<HealthChange, 'impact' | 'visual'>,
  age: number,
  outcome: ImpactOutcome,
): (LightStyle & { width: number }) | undefined {
  const { durationTicks, heavyWidth, lightWidth, heavyPhysicalRoughness } =
    combatImpactFeedback.glint;
  if (age >= durationTicks || hit.impact === 'repeated') return;

  const life = 1 - age / durationTicks;
  const heavy = hit.impact === 'heavy';
  const damage = outcome === 'damage';
  return {
    color: damage ? attackColors[hit.visual] : '#74cef5',
    pattern: damage ? 'glint' : 'halo',
    roughness: damage && heavy && hit.visual === 'physical' ? heavyPhysicalRoughness : 0,
    opacity: (heavy ? 1 : 0.72) * life,
    width: (heavy ? heavyWidth : lightWidth) * (0.7 + 0.3 * life),
  };
}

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
