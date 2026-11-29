import { RAID_ROAD_WIDTH } from '../../../game/raid/raid-rules.ts';

// Distances are metres. Adjacent pillars in the reference footage are about 1/8 road width apart.
const columns = 8;
export const RAID_ELECTRIC_GRID = {
  columns,
  width: RAID_ROAD_WIDTH / columns,
  depth: 3.6,
} as const;

// Windup, impact and stun durations are simulation ticks. Stun time is a remake tuning value.
export const RAID_COUNTERS = {
  low: { windup: 30, active: 7, damage: 20, stunTicks: 18 },
  pillar: { windup: 42, active: 9, damage: 26, stunTicks: 18 },
} as const;

const narrowBank = 3;
const wideBank = 5;
export const RAID_LIGHTNING = {
  firstWarningTick: 60,
  attackIntervalTicks: 144,
  ticksPerRow: 6,
  zigzagFromRoundFraction: 0.5,
  lowJumpClearance: 0.6,
  // The original footage shows these formations. Their rotation and timing are restoration values.
  lowFormations: ['lane', 'right', 'left', 'split', 'row', 'lane'] as const,
  // Reproduce the turning blue ground discharge in v53–55 replays.
  legacyLowCrossingRows: [
    [0, 1, 6, 7],
    [1, 6],
    [2, 5],
    [3, 4],
    [2, 5],
    [1, 6],
  ],
  pillarFormations: [
    'longitudinal',
    'three',
    'gate',
    'five',
    'crossing',
    'split',
    'bank',
    'halves',
    'pairAndEdge',
    'rightThree',
  ] as const,
  longitudinalWaves: {
    windupTicks: 33,
    intervalTicks: 45,
    columns: [
      [1, 6],
      [2, 5],
      [1, 2],
    ],
  },
  rowLifetimeTicks: 48,
  gateFollowupRows: 2,
  gateFollowupDelayTicks: 18,
  halfRoadWaves: { intervalTicks: 72, activeTicks: 27 },
  advancingHalfWaveDelay: 18,
  pairAndEdgeWaves: { intervalTicks: 84, activeTicks: 15 },
  columns: {
    left: [0, 1, 2, 3],
    right: [4, 5, 6, 7],
    lowSplit: [0, 1, 6, 7],
    pillarSplit: [1, 2, 5, 6],
    three: [0, 1, 2],
    rightThree: [5, 6, 7],
    five: [3, 4, 5, 6, 7],
    pair: [3, 4],
    fourAndOne: [0, 1, 2, 3, 7],
    gate: [
      [1, 6],
      [2, 5],
      [1, 6],
    ],
    crossingStart: 2,
  },
  pillarBanks: [
    { side: 'left', span: wideBank },
    { side: 'right', span: narrowBank },
    { side: 'left', span: narrowBank },
    { side: 'right', span: wideBank },
  ],
} as const;
