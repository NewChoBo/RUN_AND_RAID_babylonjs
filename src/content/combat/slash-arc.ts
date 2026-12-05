import type { SlashArcStyle } from './hero-fx/types.ts';

/** The arc of any skill that cuts and does not style its own. */
export const defaultSlashArc: SlashArcStyle = {
  color: '#f6fbff',
  ticks: 8,
  reachInRadii: 0.85,
  sweep: 2.4,
  thickness: 0.5,
  tilt: 0.18,
  layers: 3,
  height: 1,
  opacity: 0.9,
};

/** The reach of a cut whose hit records no radius, in metres. */
export const slashArcReach = 2.4;
