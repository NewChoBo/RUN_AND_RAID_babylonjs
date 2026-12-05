import type { TerrainSpec } from '#game/terrain/terrain.ts';

export const provingGround: TerrainSpec = {
  id: 'proving-ground',
  sizeX: 60,
  sizeZ: 60,
  cell: 0.5,
  base: 0,
  spawn: { x: 0, z: -15 },
  shapes: [
    // Mount the first tread from open ground.
    { kind: 'platform', x: -18, z: -8, halfX: 1, halfZ: 2, top: 0.4 },
    // Cross onto the second tread without jumping.
    { kind: 'platform', x: -16, z: -8, halfX: 1, halfZ: 2, top: 0.8 },
    // Reach the landing and walk off its far edge.
    { kind: 'platform', x: -14, z: -8, halfX: 1, halfZ: 2, top: 1.2 },
    // Clear a low ledge with a single jump.
    { kind: 'platform', x: -18, z: 8, halfX: 3, halfZ: 3, top: 1.6 },
    // Land a higher jump or approach on the ramp from the south.
    { kind: 'platform', x: -6, z: 8, halfX: 3, halfZ: 3, top: 2.6 },
    // Reach the isolated high ledge with a double jump or jet.
    { kind: 'platform', x: 8, z: 15, halfX: 3, halfZ: 3, top: 4.2 },
    // Ascend continuously to the south edge of the middle platform.
    { kind: 'ramp', x: -6, z: 0, halfX: 1.5, halfZ: 5, axis: 'z', from: 0, to: 2.6 },
    // Break sight and stop low projectiles crossing the open floor.
    { kind: 'wall', x: 0, z: 21, halfX: 4, halfZ: 0.5, top: 4 },
    // Slide along the west side of a two-metre passage.
    { kind: 'wall', x: 14, z: -9, halfX: 0.5, halfZ: 5, top: 3 },
    // Keep the body inside the passage along its east side.
    { kind: 'wall', x: 17, z: -9, halfX: 0.5, halfZ: 5, top: 3 },
    // Mark a fall zone off the route to the high ledge.
    { kind: 'hazard', x: 21, z: 12, halfX: 2, halfZ: 2, effect: 'pit' },
    // Cross a slow zone from clear ground.
    { kind: 'hazard', x: -12, z: -20, halfX: 3, halfZ: 2, effect: 'mire' },
  ],
};
