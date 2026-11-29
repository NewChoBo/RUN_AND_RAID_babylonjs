import {
  RAID_CAST_TIMING_VERSION,
  RAID_Q_RELEASE_VERSION,
} from '../../../game/raid/raid-version.ts';
import type { RaidHero } from '../../../game/raid/heroes/hero-id.ts';
import type { Skill } from '../../../game/raid/raid-view.ts';
import { frozeTuning } from '../../../features/raid/characters/froze/tuning.ts';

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

const releases: Partial<Record<RaidHero, readonly number[]>> = {
  kaiken: [attackTiming.kaiken.crescentRelease, attackTiming.kaiken.risingMoonRelease],
  drizz: [attackTiming.drizz.graspRelease, 0, 0, attackTiming.drizz.furyRelease],
};
const qReleases: Partial<Record<RaidHero, number>> = {
  flare: attackTiming.flare.fireballRelease,
  abyss: attackTiming.abyss.orbRelease,
  froze: attackTiming.froze.lanceRelease,
};
const recovery: Partial<Record<RaidHero, readonly number[]>> = {
  hammer: [attackTiming.hammer.slamEnd, 0, 0, attackTiming.hammer.throwEnd],
  kaiken: attackTiming.kaiken.swordEnd,
  drizz: [attackTiming.drizz.graspEnd, 0, 0, attackTiming.drizz.furyEnd],
};

export function projectileReleaseTicks(hero: RaidHero, skill: Skill, version: number) {
  if (version < RAID_CAST_TIMING_VERSION) return 0;
  const release = skill === 0 && version >= RAID_Q_RELEASE_VERSION ? qReleases[hero] : undefined;
  return release ?? releases[hero]?.[skill] ?? 0;
}

export const skillRecoveryTicks = (hero: RaidHero, skill: Skill) => recovery[hero]?.[skill] ?? 0;
