/** Place a recycled piece on the moving road lattice without changing its visual phase. */
export function raidRoadGridZ(focusZ: number, originZ: number, spacing: number) {
  return originZ + Math.floor((focusZ - originZ) / spacing) * spacing;
}
