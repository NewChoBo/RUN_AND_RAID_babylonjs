import { fromLegacyHealth } from '../../combat/health-units.ts';
import { chartStats } from '#content/combat/hero-stats.ts';
export const stats = {
  ...chartStats.jade,
  power: 0,
  effectPower: fromLegacyHealth(10),
  radius: 3.4,
} as const;
export const lightningAffinity = { magicResistance: 12.5, magicPenetrationPercent: 10 } as const;
export const dischargeRadius = 3;
// The orb's carrier runs this much faster for a second, by W rank (guide 5745).
export const dischargeHastePercent = [20, 25, 30, 35] as const;
// Half the guide's "범위 7m" and "범위 1.2m", which are diameters (guide 5745).
export const chainHopRadius = 3.5;
export const novaRadius = 0.6;
export const ultimateReach = 8;
// Chain Lightning moves on a beat: one hop now, then one every this many ticks at 30 Hz.
export const chainHopTicks = 6;
// How many leaps a chain makes. It needs an enemy among them to be cast at all.
export const chainHops = 4;
// Call Lightning: five pillars rise together on the nova first while their paths show on the
// ground, then burst out at an even pace, hitting what they pass. In the original (p8T0apEb8d0,
// 4:16) the column stood about 0.8 s before parting; the quick spread is from play videos the
// user checked. Ticks at 30 Hz.
export const ultimateGatherTicks = 24;
export const ultimateSpreadTicks = 12;
// The five directions, in degrees from where the carrier faces. The original's lean toward the
// front is from play memory; these angles are the remake's.
export const ultimateHeadings = [0, 60, -60, 132, -132] as const;
