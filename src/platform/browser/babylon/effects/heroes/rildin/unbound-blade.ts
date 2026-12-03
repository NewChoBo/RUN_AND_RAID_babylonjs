import {
  Color3,
  Constants,
  MeshBuilder,
  Quaternion,
  StandardMaterial,
  Vector3,
  type TransformNode,
} from '@babylonjs/core';
import { rildinFx } from '#content/combat/hero-fx/rildin.ts';

export function createUnboundBlade(node: TransformNode, inner: Vector3, tip: Vector3) {
  const scene = node.getScene();
  const { extension, layers, tipWidth, pulsePerTick } = rildinFx.unboundBlade;
  const edge = tip.subtract(inner).scaleInPlace(extension);
  const length = edge.length();
  const rotation = Quaternion.Identity();
  Quaternion.FromUnitVectorsToRef(Vector3.Up(), edge.scale(1 / length), rotation);

  const meshes = layers.map(({ name, width, color, opacity, pulse }) => {
    const mesh = MeshBuilder.CreateCylinder(
      'Rildin empowered blade ' + name,
      { height: length, diameterTop: tipWidth, diameterBottom: width, tessellation: 4 },
      scene,
    );
    const material = new StandardMaterial(mesh.name, scene);
    material.disableLighting = true;
    material.disableDepthWrite = true;
    material.alphaMode = Constants.ALPHA_ADD;
    material.emissiveColor = Color3.FromHexString(color);
    material.alpha = opacity;
    mesh.material = material;
    mesh.parent = node;
    mesh.position.copyFrom(inner).addInPlace(edge.scale(0.5));
    mesh.rotationQuaternion = rotation.clone();
    mesh.isPickable = false;
    mesh.setEnabled(false);
    return { mesh, material, opacity, pulse };
  });
  return {
    draw(visible: boolean, tick: number) {
      const phase = visible ? Math.sin(tick * pulsePerTick) : 0;
      for (const { mesh, material, opacity, pulse } of meshes) {
        mesh.setEnabled(visible);
        if (visible) material.alpha = opacity + pulse * phase;
      }
    },
    dispose() {
      for (const { mesh, material } of meshes) {
        mesh.dispose();
        material.dispose();
      }
    },
  };
}
