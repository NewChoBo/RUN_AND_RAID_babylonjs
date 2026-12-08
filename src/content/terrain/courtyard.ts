import type { TerrainSpec } from '#game/terrain/terrain.ts';

export const courtyard: TerrainSpec = {
  id: 'courtyard',
  sizeX: 28,
  sizeZ: 32,
  cell: 0.5,
  base: 0,
  spawn: { x: 0, z: -4 },
  shapes: [
    { kind: 'platform', x: -5, z: -2, halfX: 1.5, halfZ: 1, top: 1 },
    { kind: 'platform', x: 5, z: 2, halfX: 1.5, halfZ: 1, top: 1 },
    { kind: 'wall', x: -8, z: 4, halfX: 0.8, halfZ: 2, top: 2.5 },
    { kind: 'wall', x: 8, z: -4, halfX: 0.8, halfZ: 2, top: 2.5 },
    { kind: 'wall', x: -13.5, z: 0, halfX: 0.5, halfZ: 16, top: 2.8 },
    { kind: 'wall', x: 13.5, z: 0, halfX: 0.5, halfZ: 16, top: 2.8 },
    { kind: 'wall', x: 0, z: -15.5, halfX: 14, halfZ: 0.5, top: 2.8 },
    { kind: 'wall', x: 0, z: 15.5, halfX: 14, halfZ: 0.5, top: 2.8 },
  ],
};
