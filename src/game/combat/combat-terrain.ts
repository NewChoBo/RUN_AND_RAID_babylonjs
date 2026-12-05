import { planarDistance } from '../../shared/math.ts';
import type { SkillGeometry } from './skill-targeting.ts';
import type { PawnPosition } from '../pawn/pawn.ts';
import type { CombatantView, CombatPoint } from './combat-state.ts';
import { activeSlow } from './crowd-control.ts';
import { AERIAL_LANDING_TICK } from '../pawn/aerial-dash.ts';
import { authoredTicksAtRate } from '../session/tick-time.ts';
import { leapTravelTicks } from './air-timing.ts';
import { pointFacing } from './combat-facing.ts';
import { feetHeight } from './combat-floor.ts';
import type { TerrainHazard, TerrainQuery } from '../terrain/terrain.ts';
import {
  dashTravelProgress,
  eyeHeight,
  travelLocked,
  type CombatGround,
  type CombatSight,
} from './combat-ground.ts';

/** Hosts with a stationary ground frame supply their own locomotion and world boundary. */
export interface CombatTerrain {
  move(point: PawnPosition, yaw: number, magnitude: number, tickRate: number): PawnPosition;
  bound(point: PawnPosition): PawnPosition;
  /** Height of the ground at a point, on ground with height. */
  floorAt?(point: PawnPosition): number;
  /** The highest edge a body walks up or down without jumping or falling. */
  readonly stepHeight?: number;
  /** What hurts or hinders a body standing at a point. */
  hazardAt?(point: PawnPosition): TerrainHazard['effect'] | undefined;
  /** Whether a body may be placed at a point at all: inside the bounds and not in a wall. */
  placeable?(point: PawnPosition): boolean;
  /** Whether the straight line between two points in space passes through a wall or cliff. */
  rayBlocked?(a: PawnPosition & { y: number }, b: PawnPosition & { y: number }): boolean;
}

/** How much slower a body wades through a mire. */
export const mireSpeedScale = 0.5;

/**
 * Ground from a baked map (`terrain/`): bodies run `speed` metres a second, times `speedOf` for
 * each body, climb only what their feet reach, slide along walls, and keep `radius` off them.
 */
export function mapTerrain(
  map: TerrainQuery,
  {
    speed,
    speedOf = () => 1,
    radius = 0,
  }: { speed: number; speedOf?: (body: PawnPosition) => number; radius?: number },
): CombatTerrain {
  const { minX, maxX, minZ, maxZ } = map.bounds;
  // A body's feet: its floor and its jump, or the ground under a bare point.
  const feet = (point: PawnPosition) =>
    'floor' in point && 'jumping' in point
      ? feetHeight(point as CombatantView)
      : map.groundAt(point.x, point.z);
  return {
    move(point, yaw, magnitude, tickRate) {
      const wading = map.hazardAt(point.x, point.z) === 'mire' ? mireSpeedScale : 1;
      const distance = (speed * magnitude * speedOf(point) * wading) / tickRate;
      const dx = Math.sin(yaw) * distance;
      const dz = Math.cos(yaw) * distance;
      return map.move(point, dx, dz, feet(point), radius);
    },
    bound: ({ x, z }) => ({
      x: Math.max(minX + radius, Math.min(maxX - radius, x)),
      z: Math.max(minZ + radius, Math.min(maxZ - radius, z)),
    }),
    floorAt: ({ x, z }) => map.groundAt(x, z),
    stepHeight: map.limits.step,
    hazardAt: ({ x, z }) => map.hazardAt(x, z),
    placeable: ({ x, z }) => map.standable(x, z, Infinity),
    rayBlocked: (a, b) => map.rayBlocked(a, b),
  };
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
    canStandAt: (point) =>
      planarDistance(point, terrain.bound(point)) <= 1e-9 && (terrain.placeable?.(point) ?? true),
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

/** Ground that stands still: bodies run where they steer, and stop at the terrain's boundary. */
export function terrainGround(terrain: CombatTerrain): CombatGround {
  function steeringPositionAfter(runner: CombatantView, ticks: number): CombatPoint {
    const { x, z, steeringStrength } = runner;
    if (!steeringStrength || !ticks) return { x, z };
    return terrainRunnerPositionAfter(terrain, runner, ticks, steeringStrength);
  }
  return {
    positionAfter(r, ticks) {
      if (travelLocked(r)) return { x: r.x, z: r.z };
      if (r.dash?.airSteering)
        return steeringPositionAfter(r, Math.min(ticks, r.dash.ticks - r.dash.elapsed));
      // A steered charge runs its own way at its own pace: slows and haste do not change it.
      if (r.dash?.steeredRun) {
        const left = Math.min(ticks, r.dash.ticks - r.dash.elapsed);
        return terrain.move(r, r.dash.facing ?? r.yaw, left * r.dash.steeredRun, r.tickRate);
      }
      if (r.dash) {
        const { from, to } = r.dash;
        const age = Math.min(r.dash.ticks, r.dash.elapsed + ticks);
        const t = dashTravelProgress(r.dash, age, r.tickRate);
        return terrain.bound({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t });
      }
      if (r.leap) {
        const { from, to, elapsed } = r.leap;
        const leapTicks = leapTravelTicks(r.tickRate);
        const t = Math.min(leapTicks, elapsed + ticks) / leapTicks;
        const end = terrain.bound(to);
        return { x: from.x + (end.x - from.x) * t, z: from.z + (end.z - from.z) * t };
      }
      // Keep steering intent through a stagger so held controls resume on recovery.
      return terrainRunnerPositionAfter(terrain, r, ticks, r.side);
    },
    planDash(from, point, ticks, travel) {
      const { aerialVolley } = travel;
      const landingTicks = authoredTicksAtRate(AERIAL_LANDING_TICK, from.tickRate);
      if (travel.airSteering) {
        const end = steeringPositionAfter(from, landingTicks);
        return { to: end, end, aerialVolley, aerialFlightOnly: true, ticks: landingTicks };
      }
      if (travel.runSpeedScale !== undefined)
        point = terrain.move(
          from,
          Math.atan2(point.x - from.x, point.z - from.z),
          ticks * travel.runSpeedScale,
          from.tickRate,
        );
      const end = terrain.bound(point);
      return {
        to: end,
        end,
        aerialVolley,
        ...(aerialVolley && { aerialFlightOnly: true, ticks: landingTicks }),
      };
    },
    restingPoint: (_runner, point) => terrain.bound(point),
    ...(terrain.floorAt && { floorAt: terrain.floorAt, stepHeight: terrain.stepHeight }),
    ...(terrain.hazardAt && { hazardAt: terrain.hazardAt }),
    ...(terrain.rayBlocked && { blockedAlong: blockedAlong(terrain.rayBlocked) }),
  };
}

/**
 * The first point along a level line where `rayBlocked` says the way is shut, found by halving:
 * a fraction from 0 to 1, or null when the whole line is clear.
 */
function blockedAlong(rayBlocked: NonNullable<CombatTerrain['rayBlocked']>) {
  return (from: CombatPoint, to: CombatPoint, height: number) => {
    const at = (t: number) => ({
      x: from.x + (to.x - from.x) * t,
      z: from.z + (to.z - from.z) * t,
      y: height,
    });
    const start = at(0);
    if (!rayBlocked(start, at(1))) return null;
    let clear = 0,
      shut = 1;
    for (let i = 0; i < 12; i++) {
      const mid = (clear + shut) / 2;
      if (rayBlocked(start, at(mid))) shut = mid;
      else clear = mid;
    }
    return clear;
  };
}

/**
 * Sight over ground with walls and cliffs: a body is seen when the line from the viewer's eyes
 * to it is clear. Everything else follows `base`.
 */
export function terrainSight(terrain: CombatTerrain, base: CombatSight = openSight): CombatSight {
  const rayBlocked = terrain.rayBlocked;
  if (!rayBlocked) return base;
  return {
    ...base,
    canSee(viewer, point, height, aim) {
      const floor = (body: PawnPosition) =>
        'floor' in body ? (body as CombatantView).floor : (terrain.floorAt?.(body) ?? 0);
      const eye = { x: viewer.x, z: viewer.z, y: floor(viewer) + eyeHeight };
      const mark = { x: point.x, z: point.z, y: floor(point) + height };
      return !rayBlocked(eye, mark) && base.canSee(viewer, point, height, aim);
    },
  };
}

/** Nothing hides a body, and a basic attack follows the attacker's aim. */
export const openSight: CombatSight = {
  canSee: () => true,
  basicReaches(runner, point, aimYaw) {
    const yaw = pointFacing(runner, point);
    return aimYaw === undefined || yaw === undefined || Math.cos(yaw - aimYaw) >= Math.SQRT1_2;
  },
};
