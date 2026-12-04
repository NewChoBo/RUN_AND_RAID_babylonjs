import { boundSurvivalPoint } from './field-movement.ts';

/** The slime as the practice field's enemy: it hunts the player and comes back after it falls. */
export const slimeEncounter = { respawnSeconds: 4 } as const;

export function slimeSpawn(player: { x: number; z: number }) {
  return boundSurvivalPoint({ x: player.x, z: player.z + (player.z > 48 ? -9 : 9) });
}
