import type { MotionClips } from '../actors/combat-motion.ts';

interface ClipLength {
  readonly name: string;
  readonly length: number;
}

export interface SurvivalMotionMetadata {
  readonly hero?: readonly ClipLength[] | null;
  readonly slime?: readonly ClipLength[] | null;
  /** Height in model space, before applying the stage's hero scale. */
  readonly heroHeight?: number | null;
}

function motionClips(clips?: readonly ClipLength[] | null): MotionClips {
  const lengths = new Map(clips?.map(({ name, length }) => [name, length]));
  return {
    has: (name) => lengths.has(name),
    duration: (name) => lengths.get(name) ?? 0,
  };
}

export function createSurvivalModelMotion(heroScale: number, metadata?: SurvivalMotionMetadata) {
  return {
    hero: motionClips(metadata?.hero),
    heroHeight: metadata?.heroHeight ? metadata.heroHeight * heroScale : 2.28,
    slime: motionClips(metadata?.slime),
  };
}
