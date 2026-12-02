import type { PawnPosition } from '../pawn/pawn.ts';

/** Hosts with a stationary ground frame supply their own locomotion and world boundary. */
export interface CombatTerrain {
  move(point: PawnPosition, yaw: number, magnitude: number, tickRate: number): PawnPosition;
  bound(point: PawnPosition): PawnPosition;
}
