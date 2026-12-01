export const millisecondsToTicks = (milliseconds: number, tickRate: number) =>
  (milliseconds * tickRate) / 1000;

export const ticksToMilliseconds = (ticks: number, tickRate: number) => (ticks * 1000) / tickRate;
