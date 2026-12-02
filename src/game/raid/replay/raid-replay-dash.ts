import { limitRaidDash } from '../movement/runner-motion.ts';
import type { RaidMatchOptions } from '../raid-match.ts';

export const planLegacyRaidDash: NonNullable<RaidMatchOptions['planDash']> = (
  runner,
  skill,
  point,
  ticks,
) => {
  if (runner.hero !== 'kaiken' || skill !== 2 || point.z < runner.z) return;

  const from = { x: runner.x, z: runner.z };
  const { runLimitX, tickRate } = runner;
  const to = limitRaidDash(from, point, 0, runLimitX, tickRate);
  return {
    to,
    end: to,
    positionAt(age) {
      const progress = age / ticks;
      return limitRaidDash(
        from,
        { x: from.x + (point.x - from.x) * progress, z: from.z + (point.z - from.z) * progress },
        0,
        runLimitX,
        tickRate,
      );
    },
  };
};
