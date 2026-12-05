import type { DashWakeStyle, SpeedLineStyle } from './hero-fx/types.ts';

/** The wake of any dash whose skill does not style its own. */
export const defaultDashWake: DashWakeStyle = {
  color: '#eef7ff',
  streak: { seconds: 0.14, maxLength: 2.8, width: 0.06, height: 0.95, opacity: 0.5 },
  lines: {
    count: 7,
    lifeTicks: 4,
    length: [0.8, 2.6],
    spread: 0.6,
    height: [0.25, 1.6],
    width: 0.022,
    opacity: 0.75,
  },
};

/** The slowest dash that leaves a wake, in metres per second. Below it a move is not a dash. */
export const dashWakeSpeed = 7;

/** The speed lines behind a skill's flying effect that does not style its own. */
export const defaultFlightLines: SpeedLineStyle = {
  count: 5,
  lifeTicks: 3,
  length: [0.7, 2.2],
  spread: 0.45,
  height: [-0.35, 0.45],
  width: 0.02,
  opacity: 0.7,
};

/** The slowest flying effect that trails speed lines, in metres per second. */
export const flightLineSpeed = 14;
