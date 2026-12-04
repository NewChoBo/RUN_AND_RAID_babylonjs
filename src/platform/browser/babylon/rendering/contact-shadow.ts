import { MeshBuilder, type Scene, type StandardMaterial } from '@babylonjs/core';
import type { SunShadows } from '@run-and-raid/engine-driver-babylon/sun-shadows.ts';

/** A cheap ground mark for actors when the scene has no active shadow map. */
export function createContactShadow(
  scene: Scene,
  name: string,
  radius: number,
  material: StandardMaterial,
  shadows: SunShadows,
) {
  const mesh = MeshBuilder.CreateDisc(name, { radius, tessellation: 18 }, scene);
  mesh.rotation.x = Math.PI / 2;
  mesh.isPickable = false;
  mesh.material = material;
  mesh.setEnabled(false);
  return {
    draw(x: number, y: number, z: number, visible = true) {
      const enabled = visible && !shadows.active;
      mesh.setEnabled(enabled);
      if (enabled) mesh.position.set(x, y, z);
    },
    hide: () => mesh.setEnabled(false),
  };
}
