export const millisecondsToTicks = (milliseconds: number, tickRate: number) =>
  (milliseconds * tickRate) / 1000;

export const ticksToMilliseconds = (ticks: number, tickRate: number) => (ticks * 1000) / tickRate;

export const secondsToTicks = (seconds: number, tickRate: number) => Math.round(seconds * tickRate);

/** Reference rate for values recorded from 30 Hz battle footage. */
export const authoredCombatHz = 30;
export const authoredTicksAtRate = (ticks: number, tickRate: number) =>
  tickRate === authoredCombatHz ? ticks : Math.round(ticks * (tickRate / authoredCombatHz));
