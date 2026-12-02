export const combatSoundIds = [
  'hammer',
  'blade',
  'bow',
  'shot',
  'fire',
  'ice',
  'void',
  'spark',
  'ward',
  'impact',
] as const;

export const combatSoundDirectory = './assets/raid/audio';
export type CombatSoundId = (typeof combatSoundIds)[number];

export interface CombatSoundCue {
  readonly clip: CombatSoundId;
  readonly tick: number;
}
