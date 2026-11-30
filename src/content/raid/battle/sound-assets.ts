export const raidSoundIds = [
  'ping',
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
  'count',
  'signal',
] as const;

export type RaidSoundId = (typeof raidSoundIds)[number];

export interface RaidSoundCue {
  readonly clip: RaidSoundId;
  readonly tick: number;
}
