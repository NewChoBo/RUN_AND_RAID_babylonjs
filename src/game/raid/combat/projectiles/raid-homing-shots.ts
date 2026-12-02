import { projectHomingShot, type HomingShotView } from '../../../combat/homing-shots.ts';
import type { RaidHero } from '../../heroes/hero-id.ts';
import type { RaidRunner, RaidTarget, Skill } from '../../raid-view.ts';
import { raidRunnerHeight, raidRunnerPositionAfter } from '../../movement/runner-motion.ts';
import { wagonTarget } from '../../arena/wagon.ts';

export type RaidHomingShot = HomingShotView<RaidHero, Skill | 'basic', RaidTarget>;

export function raidHomingAimPoint(
  shot: RaidHomingShot,
  runners: readonly RaidRunner[],
  tick: number,
  subtick: number,
) {
  if (shot.target === wagonTarget.id) {
    const at = tick + subtick;
    return { ...wagonTarget.aimPoint(shot, at), height: wagonTarget.aimHeight(at) };
  }
  const runner = typeof shot.target === 'number' ? runners[shot.target] : undefined;
  if (!runner || runner.respawn) return null;
  return {
    ...raidRunnerPositionAfter(runner, subtick),
    height: raidRunnerHeight(runner, subtick) + 1,
  };
}

export function raidHomingShotPosition(
  shot: RaidHomingShot,
  runners: readonly RaidRunner[],
  tick: number,
  subtick: number,
) {
  return projectHomingShot(shot, subtick, (fraction) =>
    raidHomingAimPoint(shot, runners, tick, fraction),
  );
}
