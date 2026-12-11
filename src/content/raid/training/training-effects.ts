import { t } from '#content/locales/locale.ts';
import { CombatEffectKind } from '#game/combat/effect-kind.ts';
import { RAID_HZ } from '#game/raid/raid-rules.ts';
import type { CombatAttackVisual } from '#content/combat/attack-effects.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';

const effects = [
  [CombatEffectKind.Stun, 'magic', '#f6c46f'],
  [CombatEffectKind.Silence, 'magic', '#b497df'],
  [CombatEffectKind.Slow, 'ice', '#73bddb'],
  [CombatEffectKind.Taunt, 'physical', '#db795b'],
  [CombatEffectKind.Blind, 'magic', '#aa9fc3'],
  [CombatEffectKind.Frostbite, 'ice', '#c9edf7'],
  [CombatEffectKind.Burn, 'fire', '#cf7040'],
  [CombatEffectKind.KnockUp, 'physical', '#ddd4ab'],
  [CombatEffectKind.Push, 'physical', '#dabc87'],
  [CombatEffectKind.Pull, 'magic', '#9e77b8'],
  [CombatEffectKind.Barrier, 'physical', '#73aaff'],
  [CombatEffectKind.Counter, 'ice', '#8ed6ea'],
  [CombatEffectKind.Lifesteal, 'heal', '#86cf9d'],
  [CombatEffectKind.Poison, 'poison', '#aada55'],
  [CombatEffectKind.Confuse, 'magic', '#e79cc4'],
] as const satisfies readonly (readonly [
  effect: CombatEffectKind,
  hit: CombatAttackVisual,
  mist: string,
])[];

export type TrainingEffect = (typeof effects)[number][0];
export const trainingExhibitLabelRange = { full: 3, fadeOut: 12 } as const;
export const trainingEffectTiming = {
  loopTicks: 4 * RAID_HZ,
  activeTicks: 3 * RAID_HZ,
  mistRiseTicks: 7,
  mistFadeTicks: 20,
  slowPercent: 40,
} as const;

export const trainingMistArt = {
  layers: 3,
  opacity: 0.52,
  opacityStep: 0.16,
  driftRadiansPerSecond: 1.4,
  spreadMetres: 0.45,
  spreadStepMetres: 0.14,
  heightMetres: 0.53,
  heightStepMetres: 0.28,
  bobMetres: 0.1,
  diameterMetres: 1.36,
  diameterStepMetres: 0.18,
} as const;

export const trainingMistIconArt = {
  count: 3,
  firstTick: 3,
  intervalTicks: RAID_HZ,
  staggerTicks: 4,
  lifetimeTicks: 21,
  popTicks: 5,
  fadeTicks: 9,
  opacity: 0.79,
  radiusMetres: 0.94,
  driftMetres: 0.28,
  heightMetres: 0.68,
  riseMetres: 1.1,
  diameterMetres: 0.47,
} as const;

/**
 * The hero whose own effect an exhibit shows: a burn as its caster lights it, a counter with the
 * swords its caster circles. Any other exhibit borrows the practice dummy's hero.
 */
export const trainingExhibitHeroes: Partial<Record<TrainingEffect, HeroId>> = {
  [CombatEffectKind.Burn]: 'flare',
  [CombatEffectKind.Counter]: 'froze',
};

export const trainingExhibits = effects.map(([effect, visual, mist], index) => ({
  effect,
  visual,
  mist,
  x: index % 2 ? 4.15 : -4.15,
  z: 1 - Math.floor(index / 2) * 6,
  phaseOffset: (index * 19) % trainingEffectTiming.loopTicks,
}));

export function trainingEffectLabel(effect: TrainingEffect) {
  switch (effect) {
    case CombatEffectKind.Stun:
      return t('combat', 'stun');
    case CombatEffectKind.Silence:
      return t('combat', 'silence');
    case CombatEffectKind.Confuse:
      return t('combat', 'confused');
    case CombatEffectKind.Slow:
      return t('combat', 'slow', { percent: trainingEffectTiming.slowPercent });
    case CombatEffectKind.Taunt:
      return t('combat', 'taunted');
    case CombatEffectKind.Blind:
      return t('combat', 'blind');
    case CombatEffectKind.Frostbite:
      return t('combat', 'frostbite');
    case CombatEffectKind.Burn:
      return t('raid', 'trainingFxBurn');
    case CombatEffectKind.Poison:
      return t('combat', 'poisoned');
    case CombatEffectKind.KnockUp:
      return t('combat', 'knockedUp');
    case CombatEffectKind.Push:
      return t('raid', 'trainingFxPush');
    case CombatEffectKind.Pull:
      return t('raid', 'trainingFxPull');
    case CombatEffectKind.Barrier:
      return t('raid', 'trainingFxBarrier');
    case CombatEffectKind.Counter:
      return t('raid', 'trainingFxCounter');
    case CombatEffectKind.Lifesteal:
      return t('raid', 'trainingFxLifesteal');
  }
}
