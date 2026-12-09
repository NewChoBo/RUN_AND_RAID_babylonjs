import {
  resolveSkill as resolveCombatSkill,
  type SkillGeometry,
  type TargetRead,
} from '../../combat/skills/skill-targeting.ts';
import type { CombatantView } from '../../combat/combat-state.ts';
import {
  RAID_REAR_Z,
  limitRaidPlacement,
  planRaidDash,
  raidCanStandAt,
  raidGroundPointAfter,
} from '../movement/runner-motion.ts';
import { RAID_HZ, RAID_RUN_LIMIT_X } from '../raid-rules.ts';
import { leapTravelTicks } from '../../combat/movement/air-timing.ts';

export function raidSkillGeometry(runner: CombatantView): SkillGeometry {
  const { tickRate = RAID_HZ } = runner;
  const runLimitX = RAID_RUN_LIMIT_X;
  return {
    leapTicks: leapTravelTicks(tickRate),
    bound: (point, ticks) => limitRaidPlacement(point, ticks, runLimitX, tickRate),
    canStandAt: (point) => raidCanStandAt(point, runLimitX),
    groundAreaActive: (point, radius) => point.z + radius >= RAID_REAR_Z,
    groundPointAfter: (point, ticks) => raidGroundPointAfter(point, ticks, tickRate),
    dashEnd: (point, ticks, travel) => planRaidDash(runner, point, ticks, travel).end,
  };
}

type AimArguments =
  Parameters<typeof resolveCombatSkill> extends [TargetRead, SkillGeometry, ...infer Args]
    ? Args
    : never;

export function resolveSkill(combat: TargetRead, ...args: AimArguments) {
  return resolveCombatSkill(combat, raidSkillGeometry(combat.self), ...args);
}
