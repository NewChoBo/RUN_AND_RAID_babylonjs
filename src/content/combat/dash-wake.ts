import type { DashWakeStyle } from './hero-fx/types.ts';

/** The wake of any dash whose skill does not style its own. */
export const defaultDashWake: DashWakeStyle = {
  color: '#eef7ff',
  streak: { seconds: 0.12, maxLength: 2.4, width: 0.14, height: 0.95, opacity: 0.5 },
  lines: {
    count: 5,
    lifeTicks: 4,
    length: [0.5, 1.6],
    spread: 0.55,
    height: [0.25, 1.6],
    width: 0.035,
    opacity: 0.7,
  },
};

/** The slowest dash that leaves a wake, in metres per second. Below it a move is not a dash. */
export const dashWakeSpeed = 7;
