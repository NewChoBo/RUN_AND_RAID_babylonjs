import {
  Color3,
  Constants,
  MeshBuilder,
  Quaternion,
  StandardMaterial,
  Vector3,
  type TransformNode,
} from '@babylonjs/core';

const extension = 1.55;

export function createUnboundBlade(node: TransformNode, inner: Vector3, tip: Vector3) {
  const scene = node.getScene();
  const edge = tip.subtract(inner).scaleInPlace(extension);
  const length = edge.length();
  const rotation = Quaternion.Identity();
  Quaternion.FromUnitVectorsToRef(Vector3.Up(), edge.scale(1 / length), rotation);

  const layers = [
    { name: 'halo', width: 0.24, color: '#ffab3d', alpha: 0.36 },
    { name: 'edge', width: 0.11, color: '#fff0b1', alpha: 0.92 },
  ].map(({ name, width, color, alpha }) => {
    const mesh = MeshBuilder.CreateCylinder(
      'Rildin empowered blade ' + name,
      { height: length, diameterTop: 0.006, diameterBottom: width, tessellation: 4 },
      scene,
    );
    const material = new StandardMaterial(mesh.name, scene);
    material.disableLighting = true;
    material.disableDepthWrite = true;
    material.alphaMode = Constants.ALPHA_ADD;
    material.emissiveColor = Color3.FromHexString(color);
    material.alpha = alpha;
    mesh.material = material;
    mesh.parent = node;
    mesh.position.copyFrom(inner).addInPlace(edge.scale(0.5));
    mesh.rotationQuaternion = rotation.clone();
    mesh.isPickable = false;
    mesh.setEnabled(false);
    return { mesh, material };
  });
  return {
    draw(visible: boolean, tick: number) {
      for (const { mesh } of layers) mesh.setEnabled(visible);
      if (visible) layers[0]!.material.alpha = 0.36 + 0.1 * Math.sin(tick * 0.65);
    },
    dispose() {
      for (const { mesh, material } of layers) {
        mesh.dispose();
        material.dispose();
      }
    },
  };
}
