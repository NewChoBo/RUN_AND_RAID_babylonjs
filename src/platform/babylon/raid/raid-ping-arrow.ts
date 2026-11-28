import { Color3, Mesh, StandardMaterial, VertexData, type Scene } from '@babylonjs/core';
import { WAGON } from '../../../game/raid/raid-rules.ts';
import type { RaidMovementPing } from '../../../game/raid/raid-view.ts';

const headHalfWidth = 2.4;
// GM guide #1034 shows the forward shaft extending from the foreground to the centre chevron.
const advanceLength = 14;
const advanceTipZ = WAGON.z - 2;
// Keep the rearward point in sight even from the front of the formation.
const retreatLength = 5;
const retreatTailZ = WAGON.z - 1.3;

export function createRaidPingArrow(scene: Scene) {
  const arrow = new Mesh('team ping ground arrow', scene);
  const gold = new StandardMaterial('team ping amber', scene);
  gold.emissiveColor = Color3.FromHexString('#ffb72f');
  gold.disableLighting = gold.disableDepthWrite = true;
  gold.backFaceCulling = false;
  const shape = new VertexData();
  // The tail fades into the road. A second, detached chevron defines the point in perspective.
  const vertices = [
    // x, forward distance as a fraction of the arrow length, opacity
    [-1.35, 0, 0.32],
    [1.35, 0, 0.32],
    [-1.35, 0.7, 0.67],
    [1.35, 0.7, 0.67],
    [-1.9, 0.7, 0.74],
    [1.9, 0.7, 0.74],
    [0, 0.88, 0.9],
    [-headHalfWidth, 0.78, 0.82],
    [0, 0.92, 0.95],
    [headHalfWidth, 0.78, 0.82],
    [-headHalfWidth, 0.84, 0.88],
    [0, 1, 0.98],
    [headHalfWidth, 0.84, 0.88],
  ] as const;
  shape.positions = vertices.flatMap(([x, z]) => [x, 0, z]);
  shape.colors = vertices.flatMap(([, , alpha]) => [1, 1, 1, alpha]);
  shape.indices = [0, 2, 1, 1, 2, 3, 4, 6, 5, 7, 10, 8, 8, 10, 11, 8, 11, 9, 9, 11, 12];
  shape.applyToMesh(arrow);
  arrow.material = gold;
  arrow.hasVertexAlpha = true;
  arrow.isPickable = false;
  arrow.setEnabled(false);

  return (movement?: RaidMovementPing) => {
    arrow.setEnabled(movement !== undefined);
    if (!movement) return;
    const advance = movement === 'advance';
    arrow.position.set(0, 0.035, advance ? advanceTipZ - advanceLength : retreatTailZ);
    arrow.rotation.y = advance ? 0 : Math.PI;
    arrow.scaling.set(advance ? 1 : 0.95, 1, advance ? advanceLength : retreatLength);
  };
}
