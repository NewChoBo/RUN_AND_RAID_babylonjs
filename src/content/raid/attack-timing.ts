/** Contact and release frames measured in the battle GLBs, authored at 30 fps. */
export const attackTiming = {
  hammer: {
    basic: 7,
    slamContact: 10,
    slamEnd: 26,
    throwRelease: 17,
    throwEnd: 26,
    throwSpeed: 18,
    throwSpinPerTick: 0.48,
  },
  kaiken: { basic: 6, crescentRelease: 11, risingMoonRelease: 4 },
  drizz: { graspRelease: 8, graspEnd: 37, furyRelease: 9, furyEnd: 42 },
  flare: { fireballRelease: 12 },
  abyss: { orbRelease: 8 },
  froze: { lanceRelease: 4 },
} as const;
