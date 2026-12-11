import {
  Color3,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  type Scene,
} from '@babylonjs/core';
import { labelCanvas, labelPainter } from '@run-and-raid/engine-core/runtime/label-painter.ts';

/** A camera-facing quad with a canvas texture, for a label painted in 2D. */
export function createLabelQuad(scene: Scene, name: string) {
  const mesh = MeshBuilder.CreatePlane(name, { size: 1 }, scene);
  mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
  mesh.isPickable = false;
  mesh.setEnabled(false);
  const texture = new DynamicTexture(
    name + ' words',
    { width: labelCanvas.width, height: labelCanvas.height },
    scene,
    false,
  );
  texture.hasAlpha = true;
  // A dynamic texture is not ready until its first upload, and the stage waits for it while it
  // warms. Upload the blank canvas now.
  texture.update();
  const material = new StandardMaterial(name + ' words', scene);
  material.disableLighting = true;
  material.disableDepthWrite = true;
  material.backFaceCulling = false;
  material.diffuseColor = Color3.Black();
  material.diffuseTexture = material.emissiveTexture = texture;
  material.useAlphaFromDiffuseTexture = true;
  material.transparencyMode = StandardMaterial.MATERIAL_ALPHABLEND;
  mesh.material = material;
  return { mesh, texture, paint: labelPainter(texture.getContext()) };
}
