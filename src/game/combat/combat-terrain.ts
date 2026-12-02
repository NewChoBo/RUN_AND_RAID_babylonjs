import { planarDistance } from '../../shared/math.ts';
import type { SkillGeometry } from './skill-targeting.ts';
import type { PawnPosition } from '../pawn/pawn.ts';

/** Hosts with a stationary ground frame supply their own locomotion and world boundary. */
export interface CombatTerrain {
  move(point: PawnPosition, yaw: number, magnitude: number, tickRate: number): PawnPosition;
  bound(point: PawnPosition): PawnPosition;
}

export function terrainSkillGeometry(terrain: CombatTerrain, tickRate: number): SkillGeometry {
  return {
    leapTicks: Math.round(0.5 * tickRate),
    bound: (point) => terrain.bound(point),
    canStandAt: (point) => planarDistance(point, terrain.bound(point)) <= 1e-9,
    groundAreaActive: (point, radius) => planarDistance(point, terrain.bound(point)) <= radius,
    groundPointAfter: (point) => point,
    dashEnd: (point) => terrain.bound(point),
  };
}
