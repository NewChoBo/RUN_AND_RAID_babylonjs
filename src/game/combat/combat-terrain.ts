import { planarDistance } from '../../shared/math.ts';
import type { SkillGeometry } from './skill-targeting.ts';
import type { PawnPosition } from '../pawn/pawn.ts';
import type { CombatantView } from './combat-state.ts';
import { activeSlow } from './crowd-control.ts';
import { AERIAL_LANDING_TICK } from '../pawn/aerial-dash.ts';
import { authoredTicksAtRate } from '../session/tick-time.ts';

/** Hosts with a stationary ground frame supply their own locomotion and world boundary. */
export interface CombatTerrain {
  move(point: PawnPosition, yaw: number, magnitude: number, tickRate: number): PawnPosition;
  bound(point: PawnPosition): PawnPosition;
}

export function locomotionSpeedScale(runner: CombatantView) {
  return (1 - (activeSlow(runner)?.percent ?? 0) / 100) * (runner.hasteTicks ? 1.2 : 1);
}

export function terrainRunnerPositionAfter(
  terrain: CombatTerrain,
  runner: CombatantView,
  ticks: number,
  strength: number,
) {
  return terrain.move(
    runner,
    runner.yaw,
    strength * ticks * locomotionSpeedScale(runner),
    runner.tickRate,
  );
}

export function terrainSkillGeometry(terrain: CombatTerrain, tickRate: number): SkillGeometry {
  return {
    leapTicks: Math.round(0.5 * tickRate),
    bound: (point) => terrain.bound(point),
    canStandAt: (point) => planarDistance(point, terrain.bound(point)) <= 1e-9,
    groundAreaActive: (point, radius) => planarDistance(point, terrain.bound(point)) <= radius,
    groundPointAfter: (point) => point,
    dashEnd: (point, _ticks, travel, runner) =>
      travel.airSteering
        ? terrainRunnerPositionAfter(
            terrain,
            runner,
            authoredTicksAtRate(AERIAL_LANDING_TICK, tickRate),
            runner.steeringStrength,
          )
        : terrain.bound(point),
  };
}
