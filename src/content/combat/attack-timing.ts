import type { HeroId } from '#game/heroes/hero-id.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import { frozeTuning } from '#game/heroes/froze/tuning.ts';
import { secondsToTicks } from '#game/session/tick-time.ts';
import { clipSwingFrames } from './clip-swings.ts';

export const attackFramesPerSecond = 30;
export const attackFrameTicks = (frames: number, tickRate: number) =>
  secondsToTicks(frames / attackFramesPerSecond, tickRate);

/** Contact and release frames measured in the battle GLBs, authored at 30 fps. */
export const attackTiming = {
  hammer: {
    basic: 7,
    slamContact: 10,
    leapContact: 16,
    slamEnd: 26,
    throwRelease: 17,
    throwEnd: 26,
    throwSpeed: 18,
    throwSpinPerTick: 0.48,
  },
  kaiken: { basic: 6, crescentRelease: 11, risingMoonRelease: 4, swordEnd: [30, 38] },
  drizz: { graspRelease: 8, graspEnd: 37, furyRelease: 9, furyEnd: 42 },
  flare: { fireballRelease: 12 },
  abyss: { orbRelease: 8 },
  froze: { lanceRelease: frozeTuning.q.releaseTicks },
} as const;

/** Basic-attack contact frames measured in the battle GLBs. `clips` limits one to those clips. */
const basicContact: Partial<Record<HeroId, { frames: number; clips?: readonly string[] }>> = {
  hammer: { frames: attackTiming.hammer.basic },
  kaiken: { frames: attackTiming.kaiken.basic, clips: ['basic'] },
};

/** Confirmed contact frames where available, with provisional times for the remaining kits. */
export function basicContactSeconds(kit: HeroId, projectile: boolean) {
  const frames = basicContact[kit]?.frames ?? (projectile ? 4 : 6);
  return frames / attackFramesPerSecond;
}

const releases: Partial<Record<HeroId, readonly number[]>> = {
  kaiken: [attackTiming.kaiken.crescentRelease, attackTiming.kaiken.risingMoonRelease],
  drizz: [attackTiming.drizz.graspRelease, 0, 0, attackTiming.drizz.furyRelease],
};
const qReleases: Partial<Record<HeroId, number>> = {
  flare: attackTiming.flare.fireballRelease,
  abyss: attackTiming.abyss.orbRelease,
  froze: attackTiming.froze.lanceRelease,
};
const recovery: Partial<Record<HeroId, readonly number[]>> = {
  hammer: [attackTiming.hammer.slamEnd, 0, 0, attackTiming.hammer.throwEnd],
  kaiken: attackTiming.kaiken.swordEnd,
  drizz: [attackTiming.drizz.graspEnd, 0, 0, attackTiming.drizz.furyEnd],
};

/** Releases timed in seconds after the cast instead of by a clip frame. */
const releaseSeconds: Partial<Record<HeroId, Partial<Record<Skill, number>>>> = {
  vallet: { 3: 1 },
};

export function projectileReleaseTicks(hero: HeroId, skill: Skill, tickRate: number) {
  const seconds = releaseSeconds[hero]?.[skill];
  if (seconds !== undefined) return seconds * tickRate;
  const release = skill === 0 ? qReleases[hero] : undefined;
  return attackFrameTicks(release ?? releases[hero]?.[skill] ?? 0, tickRate);
}

export const skillRecoveryTicks = (hero: HeroId, skill: Skill, tickRate = attackFramesPerSecond) =>
  attackFrameTicks(recovery[hero]?.[skill] ?? 0, tickRate);

/**
 * Strikes chosen by eye in clips the bake leaves out because they strike more than once: the
 * frame the match's one release belongs to.
 */
const strikeChoices: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  // Ella's Q throws twice; Freesia's kit she plays releases one shot, on the first throw.
  ella: { pulse: 13 },
};

/**
 * When an attack clip strikes, in seconds into the clip: the frame measured by hand for the
 * attacks the match times by (`attackTiming`), then a frame chosen by eye (`strikeChoices`), else
 * the frame found in the model (`clip-swings.ts`). Undefined where neither knows it, as a staff twirl.
 */
export function clipStrikeSeconds(hero: HeroId, clip: string, skill: Skill | 'basic') {
  const basic = basicContact[hero];
  const measured =
    skill === 'basic'
      ? basic && (basic.clips?.includes(clip) ?? true)
        ? basic.frames
        : undefined
      : ((skill === 0 ? qReleases[hero] : undefined) ?? releases[hero]?.[skill]) || undefined;
  const frame = measured ?? strikeChoices[hero]?.[clip] ?? clipSwingFrames[hero]?.[clip];
  return frame === undefined ? undefined : frame / attackFramesPerSecond;
}
