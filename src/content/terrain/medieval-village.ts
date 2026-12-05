import type { TerrainShape, TerrainSpec } from '#game/terrain/terrain.ts';
import { medievalModels, propWall, type TerrainProp } from './medieval-props.ts';

/** Height of the castle plateau to the north and of the ridge to the east. */
const plateau = 3.5;
const ridge = 6;
/** Metres per model unit for the village's buildings, walls and rocks. */
const house = 6;

/** Ground shapes: the castle plateau and its ramp, the east ridge and its ramp, the pond. */
export const villageGround: readonly TerrainShape[] = [
  // The castle plateau, reached up the ramp at its centre.
  { kind: 'platform', x: 0, z: 31, halfX: 20, halfZ: 9, top: plateau },
  { kind: 'ramp', x: 0, z: 19.5, halfX: 3, halfZ: 2.5, axis: 'z', from: 0, to: plateau },
  // The east ridge: a cliff over the village along its west face, reached from the plateau.
  { kind: 'platform', x: 33, z: 17, halfX: 7, halfZ: 23, top: ridge },
  { kind: 'ramp', x: 23, z: 32, halfX: 3, halfZ: 2, axis: 'x', from: plateau, to: ridge },
  // Hills: one under the windmill in the south-west, one in the western wood, one by the pond.
  { kind: 'hill', x: -24, z: -27, halfX: 11, halfZ: 9, top: 2.6 },
  { kind: 'hill', x: -31, z: 3, halfX: 7, halfZ: 10, top: 1.8 },
  { kind: 'hill', x: 30, z: -25, halfX: 8, halfZ: 7, top: 2 },
  // A muddy pond in the south-east.
  { kind: 'hazard', x: 16, z: -28, halfX: 5, halfZ: 4, effect: 'mire' },
];

const trees: TerrainProp[] = [
  [-35, -8],
  [-33, -2],
  [-36, 4],
  [-31, 9],
  [-35, 15],
  [-32, 22],
  [-36, 28],
  [-27, 30],
  [-30, -16],
  [-36, -22],
  [8, -36],
  [-8, -36],
  [28, -34],
].map(([x, z], index) => ({
  model: index % 2 ? 'tree-a' : 'tree-b',
  x: x!,
  z: z!,
  scale: 5,
  turns: (index % 4) as 0 | 1 | 2 | 3,
  // Bodies pass under the crown and stop at the trunk.
  solid: 0.2,
}));

/**
 * A rock set astride the edge of raised ground, so its slope is the cliff's face. The half that
 * stands out over the low ground stops bodies; the half inside sinks into the raised ground.
 */
function edgeRock(
  x: number,
  z: number,
  scale: number,
  outward: 'west' | 'east' | 'south',
  index: number,
): { prop: TerrainProp; apron: TerrainShape } {
  const model = (['mountain-a', 'mountain-c', 'mountain-b'] as const)[index % 3]!;
  const reach = 0.85 * scale;
  const top = medievalModels[model].height * scale;
  const prop: TerrainProp = { model, x, z, scale, turns: (index % 4) as 0 | 1 | 2 | 3 };
  const half = reach / 2;
  const apron: TerrainShape =
    outward === 'south'
      ? { kind: 'wall', x, z: z - half, halfX: reach * 0.9, halfZ: half, top }
      : {
          kind: 'wall',
          x: outward === 'west' ? x - half : x + half,
          z,
          halfX: half,
          halfZ: reach * 0.9,
          top,
        };
  return { prop, apron };
}

/** The cliffs: the ridge's west and south faces and the plateau's sides, rock by rock. */
const cliffs = [
  ...[-2.5, 4.5, 11.5, 18.5, 25.5].map((z, i) => edgeRock(26, z, 4, 'west', i)),
  ...[29.5, 36.5].map((x, i) => edgeRock(x, -6, 4, 'south', i + 1)),
  ...[25, 37.5].map((z, i) => edgeRock(20, z, 2.4, 'east', i + 2)),
  ...[24.5, 30.5, 36.5].map((z, i) => edgeRock(-20, z, 2.4, 'west', i)),
];
const cliff: TerrainProp[] = [
  ...cliffs.map(({ prop }) => prop),
  // Boulders at the foot of the plateau's front.
  { model: 'rock-c', x: -15, z: 20.8, scale: 7, solid: 0.7 },
  { model: 'rock-b', x: 13, z: 21, scale: 7, solid: 0.7 },
  { model: 'rock-d', x: -8, z: 21, scale: 6, solid: 0.7 },
];

/** Mountains past the edge of the map, so the village sits in a valley. */
const backdrop: TerrainProp[] = [
  [-48, -30],
  [-50, -8],
  [-48, 14],
  [-50, 36],
  [-28, 50],
  [-6, 52],
  [16, 50],
  [38, 50],
  [50, 30],
  [52, 6],
  [50, -18],
  [46, -42],
].map(([x, z], index) => ({
  model: (['mountain-b', 'mountain-a-grass', 'mountain-c'] as const)[index % 3]!,
  x: x!,
  z: z!,
  scale: 9,
  turns: (index % 4) as 0 | 1 | 2 | 3,
}));

/** Buildings around the plaza, on the plateau and along the roads. */
const buildings: TerrainProp[] = [
  { model: 'well', x: 0, z: -4, scale: house, solid: 0.8 },
  { model: 'home-a', x: -9, z: -13, scale: house, turns: 1 },
  { model: 'home-b', x: -16, z: -4, scale: house, turns: 1 },
  { model: 'home-a', x: 9, z: -13, scale: house, turns: 3 },
  { model: 'home-b', x: 15, z: -4, scale: house, turns: 3 },
  { model: 'tavern', x: -12, z: 8, scale: house, turns: 2 },
  { model: 'market', x: 9, z: 7, scale: 5, turns: 2 },
  { model: 'church', x: -26, z: -12, scale: house, turns: 1 },
  { model: 'blacksmith', x: 20, z: -16, scale: 5, turns: 3 },
  // On the top of its hill.
  { model: 'windmill', x: -24, z: -27, scale: 5, y: 2.6 },
  { model: 'ruin', x: -22, z: 18, scale: 5, turns: 1 },
  // The castle and its towers on the plateau, and the wall along its front.
  { model: 'castle', x: 0, z: 33, scale: 4.5, y: plateau, turns: 2 },
  { model: 'tower-a', x: -17, z: 26, scale: 4, y: plateau },
  { model: 'tower-a', x: 17, z: 26, scale: 4, y: plateau },
  ...[-11.5, -6.5, 6.5, 11.5].map((x): TerrainProp => ({
    model: 'wall',
    x,
    z: 23.4,
    scale: 2.5,
    y: plateau,
  })),
];

/** Barrels, crates, tents and fences that dress the streets but stop nothing. */
const clutter: TerrainProp[] = [
  { model: 'barrel', x: 14, z: 10, scale: house },
  { model: 'barrel', x: 15, z: 9, scale: house },
  { model: 'crate', x: 4, z: 10.5, scale: house },
  { model: 'crate-long', x: 5, z: 3, scale: house, turns: 1 },
  { model: 'sack', x: 13, z: 3, scale: house },
  { model: 'weapon-rack', x: 16, z: -20, scale: house },
  { model: 'weapon-rack', x: 17.5, z: -20, scale: house },
  { model: 'lumber', x: 24, z: -10, scale: house },
  { model: 'wheelbarrow', x: 23, z: -21, scale: house, turns: 1 },
  { model: 'tent', x: -6, z: 15, scale: house, solid: 0.7 },
  { model: 'tent', x: 6, z: 15, scale: house, solid: 0.7 },
  { model: 'flag', x: -4, z: 23, scale: house, y: plateau },
  { model: 'flag', x: 4, z: 23, scale: house, y: plateau },
  ...[-30, -26, -22, -18].map((x): TerrainProp => ({
    model: 'fence-wood',
    x: x + 1 * 4,
    z: -36,
    scale: 4,
    turns: 1,
  })),
];

/** Every model the village places, and whether it stops bodies. */
export const villageProps: readonly TerrainProp[] = [
  ...buildings.map((prop) => ({ solid: 0.9, ...prop })),
  ...cliff,
  ...trees,
  ...clutter,
  ...backdrop,
];

/**
 * A medieval village in a valley: houses round a plaza, a castle on a plateau to the north, a
 * ridge whose cliff stands over the east side, a forest on the west and a pond in the south-east.
 */
export const medievalVillage: TerrainSpec = {
  id: 'medieval-village',
  sizeX: 80,
  sizeZ: 80,
  cell: 0.5,
  base: 0,
  spawn: { x: 0, z: -30 },
  shapes: [
    ...villageGround,
    ...cliffs.map(({ apron }) => apron),
    // Solid models inside the map stop bodies, sight and shots like walls.
    ...villageProps
      .filter((prop) => prop.solid && Math.abs(prop.x) < 40 && Math.abs(prop.z) < 40)
      .map(propWall),
  ],
};
