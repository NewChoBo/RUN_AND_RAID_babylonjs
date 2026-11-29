import { raidText as t } from '../../../content/locales/run-and-raid.ts';
import { RaidEffectKind } from '../../../game/raid/combat/raid-effect-kind.ts';
import { RAID_HZ } from '../../../game/raid/raid-rules.ts';
import type { RaidAttackVisual } from '../../../content/raid/balance/attack-effects.ts';

const effects = [
  [RaidEffectKind.Stun, 'magic', '#f6c46f'],
  [RaidEffectKind.Silence, 'magic', '#b497df'],
  [RaidEffectKind.Slow, 'ice', '#73bddb'],
  [RaidEffectKind.Taunt, 'physical', '#db795b'],
  [RaidEffectKind.Blind, 'magic', '#aa9fc3'],
  [RaidEffectKind.Frostbite, 'ice', '#c9edf7'],
  [RaidEffectKind.Burn, 'fire', '#cf7040'],
  [RaidEffectKind.KnockUp, 'physical', '#ddd4ab'],
  [RaidEffectKind.Push, 'physical', '#dabc87'],
  [RaidEffectKind.Pull, 'magic', '#9e77b8'],
  [RaidEffectKind.Barrier, 'physical', '#73aaff'],
  [RaidEffectKind.Counter, 'ice', '#8ed6ea'],
  [RaidEffectKind.Lifesteal, 'heal', '#86cf9d'],
  [RaidEffectKind.Poison, 'poison', '#aada55'],
] as const satisfies readonly (readonly [
  effect: RaidEffectKind,
  hit: RaidAttackVisual,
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
    case RaidEffectKind.Stun:
      return t('stun');
    case RaidEffectKind.Silence:
      return t('silence');
    case RaidEffectKind.Slow:
      return t('slow', { percent: trainingEffectTiming.slowPercent });
    case RaidEffectKind.Taunt:
      return t('taunted');
    case RaidEffectKind.Blind:
      return t('blind');
    case RaidEffectKind.Frostbite:
      return t('frostbite');
    case RaidEffectKind.Burn:
      return t('trainingFxBurn');
    case RaidEffectKind.Poison:
      return t('poisoned');
    case RaidEffectKind.KnockUp:
      return t('knockedUp');
    case RaidEffectKind.Push:
      return t('trainingFxPush');
    case RaidEffectKind.Pull:
      return t('trainingFxPull');
    case RaidEffectKind.Barrier:
      return t('trainingFxBarrier');
    case RaidEffectKind.Counter:
      return t('trainingFxCounter');
    case RaidEffectKind.Lifesteal:
      return t('trainingFxLifesteal');
  }
}
