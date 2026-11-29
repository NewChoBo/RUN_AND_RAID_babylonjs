// The four lobby seats alternate teams. Pick order uses lobby indices; simulation slots group teammates.
export const pickOrder: readonly number[] = [0, 1, 3, 2];
export const seatOrder = [0, 2, 1, 3] as const;
const chaseTeamSlots = [
  [0, 1],
  [2, 3],
] as const;
export const enemySlots = [chaseTeamSlots[1], chaseTeamSlots[0]] as const;
export function raidTeamOfSlot(slot: number) {
  const blueSlots: readonly number[] = chaseTeamSlots[0];
  return blueSlots.includes(slot) ? 0 : 1;
}
const chaseSpawns = [
  { x: -1.6, z: 0 },
  { x: -3.3, z: -2 },
  { x: 1.6, z: 0 },
  { x: 3.3, z: -2 },
] as const;
const respawnZ = -6;
export function raidSpawn(slot: number, respawning = false) {
  const spawn = chaseSpawns[slot]!;
  return respawning ? { x: spawn.x, z: respawnZ } : spawn;
}
export const RAID_ROOM_CAPACITY = seatOrder.length;
export const minimumOnlineSeats = 2;
export const pickTimeMs = 20_000;
export const readyTimeMs = 15_000;
export const startDelayMs = 3_000;
export const resultBannerMs = 2_500;
export const wreckAfterBannerMs = 2_500;
