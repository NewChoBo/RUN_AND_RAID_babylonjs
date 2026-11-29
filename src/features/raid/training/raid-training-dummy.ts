import { MeshBuilder, TransformNode, type Scene } from '@babylonjs/core';
import { RAID_HZ } from '../../../game/raid/raid-rules.ts';
import type { RaidPoint } from '../../../game/raid/raid-view.ts';
import { raidMaterial } from '../../../platform/babylon/raid/effects/raid-material.ts';
import type { RaidSunShadows } from '../../../platform/babylon/raid/arena/raid-sun-shadows.ts';

export function createRaidTrainingDummy(scene: Scene, shadows?: RaidSunShadows) {
  const root = new TransformNode('training dummy', scene);
  const frame = new TransformNode('dummy upper frame', scene);
  frame.parent = root;
  frame.position.y = 0.54;
  const wood = raidMaterial(scene, 'dummy oak', '#70432d');
  const straw = raidMaterial(scene, 'dummy straw', '#d3a151');
  const linen = raidMaterial(scene, 'dummy linen', '#e4c894');
  const paint = raidMaterial(scene, 'dummy painted target', '#9a3627');
  const peg = (
    name: string,
    base: number,
    top: number,
    height: number,
    y: number,
    material = wood,
  ) => {
    const post = MeshBuilder.CreateCylinder(
      name,
      {
        diameterTop: top,
        diameterBottom: base,
        height,
        tessellation: 12,
      },
      scene,
    );
    post.material = material;
    post.position.y = y;
    post.parent = frame;
    return post;
  };
  const pedestal = peg('dummy round foot', 0.83, 0.52, 0.18, 0.09);
  pedestal.parent = root;
  const upright = peg('dummy stake', 0.17, 0.13, 1.48, 0.75);
  upright.parent = root;
  const crossbar = peg('dummy crossbar', 0.18, 0.18, 1.53, 0.94);
  crossbar.rotation.z = Math.PI / 2;
  for (const side of [-1, 1]) {
    const sleeve = peg('dummy straw sleeve', 0.29, 0.23, 0.37, 0.94, straw);
    sleeve.position.x = side * 0.59;
    sleeve.rotation.z = (side * Math.PI) / 2;
    const tie = peg('dummy sleeve binding', 0.26, 0.26, 0.07, 0.94);
    tie.position.x = side * 0.51;
    tie.rotation.z = Math.PI / 2;
  }
  const body = peg('dummy straw tunic', 0.54, 0.69, 0.76, 0.7, straw);
  body.scaling.z = 0.74;
  peg('dummy sack head', 0.34, 0.44, 0.4, 1.34, linen);
  peg('dummy hat brim', 0.75, 0.64, 0.095, 1.55, straw);
  peg('dummy hat crown', 0.46, 0.19, 0.21, 1.69, straw);
  for (const side of [-1, 1]) {
    const eye = peg('dummy button eye', 0.052, 0.052, 0.038, 1.38);
    eye.rotation.x = Math.PI / 2;
    eye.position.x = side * 0.085;
    eye.position.z = -0.19;
  }
  for (const [diameter, offset, material] of [
    [0.5, -0.225, paint],
    [0.34, -0.249, linen],
    [0.18, -0.273, paint],
  ] as const) {
    const disk = peg('dummy chest target', diameter, diameter, 0.036, 0.73, material);
    disk.rotation.x = Math.PI / 2;
    disk.position.z = offset;
  }
  const model = root.getChildMeshes();
  for (const mesh of model) mesh.isPickable = false;
  const hit = MeshBuilder.CreateCapsule(
    'training dummy target',
    { height: 2.35, radius: 0.39 },
    scene,
  );
  hit.parent = root;
  hit.position.y = 1.18;
  hit.visibility = 0;
  hit.isPickable = !!shadows;
  root.setEnabled(false);
  return {
    meshes: [hit, crossbar],
    height: 2.58,
    draw(position: RaidPoint, elevation: number, age: number, reducedMotion: boolean) {
      root.setEnabled(true);
      root.position.set(position.x, elevation, position.z);
      const phase = Math.min(1, age / (0.32 * RAID_HZ));
      frame.rotation.x = reducedMotion ? 0 : 0.19 * Math.sin(phase * 2 * Math.PI) * (1 - phase);
      shadows?.setShadowMeshes(root, model);
    },
    hide() {
      root.setEnabled(false);
      shadows?.setShadowMeshes(root);
    },
  };
}
