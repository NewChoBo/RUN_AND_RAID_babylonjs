import type { CombatAttackVisual } from '#content/combat/attack-effects.ts';

import type { LightStyle } from '#engine-interface/fx.ts';
import { combatImpactFeedback } from '#content/combat/impact-feedback.ts';
import { attackColors } from '#content/combat/effect-colors.ts';
import type { HealthChange } from '#game/combat/combat-state.ts';
import type { ImpactOutcome } from '#game/combat/pawn-feedback.ts';
import { heroKit, type HeroId, type HeroKit } from '#game/heroes/hero-id.ts';

type WeaponImpact = 'blunt' | 'slash' | 'arrow' | 'bullet';
export type ImpactShape = Exclude<CombatAttackVisual, 'heal' | 'support'> | WeaponImpact;

const weaponColors: Record<WeaponImpact, string> = {
  blunt: '#ffd28a',
  slash: '#e6edff',
  arrow: '#ebd9a2',
  bullet: '#ffc990',
};
const impactColors = { ...attackColors, ...weaponColors };
const weaponContacts: Partial<
  Record<HeroKit, Partial<Record<NonNullable<HealthChange['skill']>, WeaponImpact>>>
> = {
  hammer: { basic: 'blunt', 0: 'blunt', 1: 'blunt', 2: 'blunt', 3: 'blunt' },
  longshot: { basic: 'arrow', 0: 'arrow', 1: 'arrow', 2: 'arrow', 3: 'arrow' },
  hof: { basic: 'bullet', 0: 'bullet' },
  kali: { basic: 'slash', 0: 'slash', 3: 'slash' },
  kaiken: { basic: 'slash', 0: 'slash', 1: 'slash', 2: 'slash', 3: 'slash' },
  swift: { basic: 'slash', 0: 'slash', 1: 'slash', 2: 'slash', 3: 'slash' },
  rildin: { basic: 'slash', 0: 'slash', 1: 'slash' },
  vallet: { basic: 'bullet', 0: 'bullet', 1: 'bullet', 3: 'bullet' },
};

export function impactShape(
  hit: Pick<HealthChange, 'visual' | 'impact' | 'skill'>,
  source?: HeroId,
): ImpactShape | undefined {
  const { visual, skill } = hit;
  if (visual === 'heal' || visual === 'support') return;
  if (source && skill !== undefined && (visual === 'physical' || visual === 'magic')) {
    const kit = heroKit(source);
    if (kit === 'vallet' && skill === 3 && hit.impact === 'repeated') return visual;
    return weaponContacts[kit]?.[skill] ?? visual;
  }
  return visual;
}

export const longestImpactBurstTicks = 12;
export const impactBurstDuration = (kind: ImpactShape) =>
  kind === 'physical' || kind === 'lightning' || kind in weaponColors ? 7 : longestImpactBurstTicks;

export function impactColor(kind: ImpactShape) {
  return impactColors[kind];
}

export function impactGlintStyle(
  hit: Pick<HealthChange, 'impact' | 'visual'>,
  age: number,
  outcome: ImpactOutcome,
  shape?: ImpactShape,
): (LightStyle & { width: number }) | undefined {
  const { durationTicks, heavyWidth, lightWidth, heavyPhysicalRoughness } =
    combatImpactFeedback.glint;
  if (age >= durationTicks || hit.impact === 'repeated') return;

  const life = 1 - age / durationTicks;
  const heavy = hit.impact === 'heavy';
  const damage = outcome === 'damage';
  return {
    color: damage ? (shape ? impactColor(shape) : attackColors[hit.visual]) : '#74cef5',
    pattern: damage ? 'glint' : 'halo',
    roughness:
      damage &&
      heavy &&
      (shape === 'blunt' || shape === 'physical' || (!shape && hit.visual === 'physical'))
        ? heavyPhysicalRoughness
        : 0,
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
  blunt: [
    { angle: 0.14, width: 0.17, height: 0.25 },
    { angle: 1.6, width: 0.18, height: 0.24 },
    { angle: 2.7, width: 0.11, height: 0.19 },
    { angle: 4.0, width: 0.15, height: 0.27 },
    { angle: 5.3, width: 0.12, height: 0.21 },
  ],
  slash: [
    { angle: 0.85, width: 0.035, height: 0.59 },
    { angle: 1.35, width: 0.05, height: 0.74 },
    { angle: 1.9, width: 0.026, height: 0.47 },
    { angle: 4.5, width: 0.04, height: 0.65 },
  ],
  arrow: [
    { angle: 1.2, width: 0.028, height: 0.46 },
    { angle: 1.7, width: 0.04, height: 0.57 },
    { angle: 2.2, width: 0.024, height: 0.31 },
  ],
  bullet: [
    { angle: 0.3, width: 0.025, height: 0.17 },
    { angle: 1.55, width: 0.04, height: 0.39 },
    { angle: 2.9, width: 0.035, height: 0.18 },
    { angle: 4.9, width: 0.025, height: 0.29 },
  ],
};

export type ImpactFragmentShape = keyof typeof fragmentShapes;
export const impactFragments = (kind: keyof typeof fragmentShapes) => fragmentShapes[kind];
