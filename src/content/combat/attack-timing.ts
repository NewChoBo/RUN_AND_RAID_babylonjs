import type { HeroId } from '#game/heroes/hero-id.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import { frozeTuning } from '#game/heroes/froze/tuning.ts';
import { secondsToTicks } from '#game/session/tick-time.ts';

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

/** Confirmed contact frames where available, with provisional times for the remaining kits. */
export function basicContactSeconds(kit: HeroId, projectile: boolean) {
  const frames =
    kit === 'hammer'
      ? attackTiming.hammer.basic
      : kit === 'kaiken'
        ? attackTiming.kaiken.basic
        : projectile
          ? 4
          : 6;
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

export function projectileReleaseTicks(hero: HeroId, skill: Skill, tickRate: number) {
  if (hero === 'vallet' && skill === 3) return tickRate;
  const release = skill === 0 ? qReleases[hero] : undefined;
  return attackFrameTicks(release ?? releases[hero]?.[skill] ?? 0, tickRate);
}

export const skillRecoveryTicks = (hero: HeroId, skill: Skill, tickRate = attackFramesPerSecond) =>
  attackFrameTicks(recovery[hero]?.[skill] ?? 0, tickRate);
