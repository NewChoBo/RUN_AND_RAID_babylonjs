/**
 * Which generated sound a hero makes at each stage of an attack. The ids are those of
 * tools/audio/sound-plan.json and src/content/combat/sound-takes.json; a sound plays only once a
 * take of it is adopted. docs/architecture/AUDIO.md#영웅-소리-설정
 */
export interface SoundLayer {
  readonly id: string;
  /** Seconds after the stage, for a tail that follows its head (a blast, then its embers). */
  readonly delay?: number;
  /** Share of the stage's level. */
  readonly volume?: number;
}
export type SoundRef = string | SoundLayer;
/** One sound, several layered, or none: `[]` marks a stage another stage already sounds. */
export type StageSound = SoundRef | readonly SoundRef[];

/**
 * - `cast`: the first record of a cast, at its tick (a charge or a warning before the release).
 * - `release`: the first record's release (shot, swing, placement, dash).
 * - `follow`: a later record of the same cast (a spin after the dash, a landing after the jump).
 * - `leap`: a leap leaving the ground.
 * - `impact`: an area event, a delayed field blast or a resolved motion impact.
 * - `pulse` / `end`: each pulse of a pulsing field, and the field running out.
 * - `hit`: the skill took HP; `repeat` a hit that recurs (defaults to `hit`); `dot` a lingering one.
 * - `ally`: the skill healed.
 */
export const soundStages = [
  'cast',
  'release',
  'follow',
  'leap',
  'impact',
  'pulse',
  'end',
  'hit',
  'repeat',
  'dot',
  'ally',
] as const;
export type SoundStage = (typeof soundStages)[number];
export type StageSounds = Partial<Record<SoundStage, StageSound>>;

export interface SkillSounds extends StageSounds {
  /** By combo step (the first entry is step 1), laid over the skill's own stages. */
  readonly steps?: readonly StageSounds[];
}

export const soundSlots = ['basic', 'q', 'w', 'e', 'r'] as const;
export type SoundSlot = (typeof soundSlots)[number];
export type KitSounds = Partial<Record<SoundSlot, SkillSounds>>;

export type VoiceEvent = 'attack' | 'hurt' | 'ult' | 'ko';

export interface HeroSoundProfile extends KitSounds {
  /** Sounds of a stance, read when the cast is first seen (Magnus's shield stance). */
  readonly forms?: { readonly shield?: KitSounds };
  /** Sounds for a hero's own `soundCues`, by their clip (Hof's turret shots). */
  readonly cues?: Readonly<Record<string, StageSound>>;
  readonly voice?: Readonly<Partial<Record<VoiceEvent, readonly string[]>>>;
}
