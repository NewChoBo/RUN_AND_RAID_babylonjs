import { RAID_ELECTRIC_GRID } from '#content/raid/arena/boss-lightning.ts';
import { RAID_ROAD_WIDTH } from '#game/raid/raid-rules.ts';

/** Local XZ endpoints of the pavement joints, centred on a boss grid row. */
export function raidPavementJoints(rows: number) {
  const { columns, width, depth } = RAID_ELECTRIC_GRID;
  const halfRoad = RAID_ROAD_WIDTH / 2;
  const halfLength = (rows * depth) / 2;
  const lines: [x1: number, z1: number, x2: number, z2: number][] = [];
  for (let column = 1; column < columns; column++) {
    const x = -halfRoad + column * width;
    lines.push([x, -halfLength, x, halfLength]);
  }
  for (let row = 0; row <= rows; row++) {
    const z = -halfLength + row * depth;
    lines.push([-halfRoad, z, halfRoad, z]);
  }
  return lines;
}

/** Place a recycled piece on the moving road lattice without changing its visual phase. */
export function raidRoadGridZ(focusZ: number, originZ: number, spacing: number) {
  return originZ + Math.floor((focusZ - originZ) / spacing) * spacing;
}
