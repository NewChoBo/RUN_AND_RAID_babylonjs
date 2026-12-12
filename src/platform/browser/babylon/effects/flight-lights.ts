import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';

/** Small camera-facing quads at flight samples. All entries in a pool share the first plane's geometry. */
export function createFlightLights(scene: Scene, name: string) {
  const lights: Mesh[] = [];
  let count = 0;
  return {
    draw(
      x: number,
      y: number,
      z: number,
      diameter: number,
      opacity: number,
      material: StandardMaterial,
      { rotation = 0, height }: { rotation?: number; height?: number } = {},
    ) {
      let sprite = lights[count];
      if (!sprite) {
        sprite = lights[0]?.clone(name) ?? MeshBuilder.CreatePlane(name, { size: 1 }, scene);
        sprite.isPickable = false;
        sprite.billboardMode = Mesh.BILLBOARDMODE_ALL;
        lights.push(sprite);
      }
      count++;
      sprite.material = material;
      sprite.position.set(x, y, z);
      const size = material.linkEmissiveWithDiffuse && material.diffuseTexture?.getSize();
      const aspect = size && size.width > 0 && size.height > 0 ? size.height / size.width : 1;
      sprite.scaling.set(diameter, height ?? diameter * aspect, 1);
      sprite.rotation.z = rotation;
      sprite.visibility = opacity;
      sprite.setEnabled(true);
    },
    end() {
      for (let i = count; i < lights.length; i++) lights[i]!.setEnabled(false);
      count = 0;
    },
  };
}
