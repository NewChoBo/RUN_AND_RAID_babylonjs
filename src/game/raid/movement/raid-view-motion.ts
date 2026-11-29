import { RAID_VIEW_MOTION, type RaidRunner } from '../raid-view.ts';
import { raidMovementFacing as currentFacing } from './raid-facing.ts';
import {
  raidRunnerHeight as currentHeight,
  raidRunnerPositionAfter as currentPosition,
} from './runner-motion.ts';

export function raidRunnerHeight(runner: RaidRunner, subtick = 0) {
  const sample = runner[RAID_VIEW_MOTION]?.raidRunnerHeight ?? currentHeight;
  return sample(runner, subtick);
}

export function raidRunnerPositionAfter(runner: RaidRunner, ticks: number) {
  const sample = runner[RAID_VIEW_MOTION]?.raidRunnerPositionAfter ?? currentPosition;
  return sample(runner, ticks);
}

export function raidMovementFacing(runner: RaidRunner) {
  const sample = runner[RAID_VIEW_MOTION]?.raidMovementFacing ?? currentFacing;
  return sample(runner);
}
