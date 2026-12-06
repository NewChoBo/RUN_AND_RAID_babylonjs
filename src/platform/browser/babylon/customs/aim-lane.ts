import {
  Color3,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  TransformNode,
  VertexData,
} from '@babylonjs/core';
import { AIM_LANE, type AimLaneParams } from '#presentation/combat/aim/aim-guide.ts';
import type {
  BabylonCustom,
  BabylonCustomEntry,
} from '@run-and-raid/engine-driver-babylon/babylon-driver.ts';

/**
 * A flight lane as a filled arrow, with the width the shot sweeps washed in under it. Drivers
 * without it draw the lane's fallback outline.
 */
const draw: BabylonCustom = ({ scene }) => {
  const lanes: {
    lane: TransformNode;
    width: Mesh;
    ink: StandardMaterial;
    wash: StandardMaterial;
  }[] = [];
  function addLane() {
    const index = lanes.length;
    const lane = new TransformNode('skill flight lane ' + index, scene);
    const ink = new StandardMaterial('skill flight ink ' + index, scene);
    ink.disableLighting = true;
    ink.backFaceCulling = false;
    ink.alpha = 0.86;
    const arrow = new Mesh('skill flight arrow ' + index, scene);
    arrow.parent = lane;
    arrow.material = ink;
    arrow.isPickable = false;
    // Unit-length silhouette with a broad head, legible even on a landscape phone.
    const shape = new VertexData();
    shape.positions = [
      -0.22, 0, 0, 0.22, 0, 0, -0.22, 0, 0.83, 0.22, 0, 0.83, -0.64, 0, 0.83, 0.64, 0, 0.83, 0, 0,
      1,
    ];
    shape.indices = [0, 2, 1, 1, 2, 3, 4, 6, 5];
    shape.applyToMesh(arrow);
    const wash = ink.clone('skill volley wash ' + index)!;
    wash.alpha = 0.3;
    wash.disableDepthWrite = true;
    const width = MeshBuilder.CreateGround(
      'skill travel width ' + index,
      { width: 2, height: 1 },
      scene,
    );
    width.parent = lane;
    width.position.z = 0.5;
    width.position.y = -0.01;
    width.material = wash;
    width.isPickable = false;
    const made = { lane, width, ink, wash };
    lanes.push(made);
    return made;
  }
  return (draws) => {
    for (let index = 0; index < Math.max(draws.length, lanes.length); index++) {
      const draw = draws[index];
      const { lane, width, ink, wash } = lanes[index] ?? addLane();
      lane.setEnabled(!!draw);
      if (!draw) continue;
      const { x, y, z, yaw, length, halfWidth, color } = draw.params as unknown as AimLaneParams;
      lane.position.set(x, y, z);
      lane.rotation.y = yaw;
      lane.scaling.z = length;
      ink.emissiveColor = wash.emissiveColor = Color3.FromHexString(color);
      width.setEnabled(halfWidth > 0);
      width.scaling.x = halfWidth;
    }
  };
};

export const aimLane: BabylonCustomEntry = [AIM_LANE, draw];
