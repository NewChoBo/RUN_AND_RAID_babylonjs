import {
  resolveSkill as resolveCombatSkill,
  type SkillGeometry,
  type TargetRead,
} from '../../combat/skill-targeting.ts';
import type { CombatTerrain } from '../../combat/combat-terrain.ts';
import { terrainSkillGeometry } from '../../combat/combat-terrain.ts';
import type { RaidRunner } from '../raid-view.ts';
import {
  RAID_REAR_Z,
  limitRaidPlacement,
  planRaidDash,
  raidCanStandAt,
  raidGroundPointAfter,
} from '../movement/runner-motion.ts';
import { RAID_HZ } from '../raid-rules.ts';
import { leapTravelTicks } from '../../combat/air-timing.ts';

export function raidSkillGeometry(runner: RaidRunner): SkillGeometry {
  const { runLimitX, tickRate = RAID_HZ } = runner;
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

export function resolveSkill(
  combat: TargetRead & { terrain?(): CombatTerrain | undefined },
  ...args: AimArguments
) {
  const terrain = combat.terrain?.();
  const geometry = terrain
    ? terrainSkillGeometry(terrain, combat.self.tickRate ?? RAID_HZ)
    : raidSkillGeometry(combat.self);
  return resolveCombatSkill(combat, geometry, ...args);
}
