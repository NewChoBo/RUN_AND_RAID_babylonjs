import {
  Matrix,
  Quaternion,
  TransformNode,
  Vector3,
  VertexBuffer,
  type AbstractMesh,
} from '@babylonjs/core';

/** All nine GLBs have a rigid Turret_Gun attached to the animated chassis. Bind before
 * placing the instance: the authored bore points along +Z in Babylon scene coordinates. */
export function bindHofBarrel(gun: AbstractMesh) {
  const mount = gun.parent;
  const positions = gun.getVerticesData(VertexBuffer.PositionKind);
  if (!(mount instanceof TransformNode) || !positions?.length) return;
  const world = gun.computeWorldMatrix(true);
  const sample = Vector3.Zero();
  const vertices = [];
  let front = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    Vector3.FromArrayToRef(positions, i, sample);
    const vertex = Vector3.TransformCoordinates(sample, world);
    vertices.push(vertex);
    front = Math.max(front, vertex.z);
  }
  // Average the forward rim instead of taking a corner of a bounding box.
  const rim = vertices.filter((v) => front - v.z <= 0.008);
  const muzzle = rim
    .reduce((sum, v) => sum.addInPlace(v), Vector3.Zero())
    .scaleInPlace(1 / rim.length);
  const localMuzzle = Vector3.TransformCoordinates(muzzle, Matrix.Invert(world));
  const inverse = Matrix.Invert(mount.computeWorldMatrix(true));
  const pivot = new TransformNode('Hof barrel aim', gun.getScene());
  pivot.parent = mount;
  Vector3.TransformCoordinatesToRef(new Vector3(muzzle.x, muzzle.y, 0), inverse, pivot.position);
  gun.parent = pivot;
  gun.position.subtractInPlace(pivot.position);
  const rotation = (pivot.rotationQuaternion = Quaternion.Identity());
  const up = Vector3.TransformNormal(Vector3.Up(), inverse).normalize();
  const forward = Vector3.TransformNormal(Vector3.Forward(), inverse).normalize();
  const right = Vector3.Cross(up, forward).normalize();
  const pitch = Quaternion.Identity();
  return {
    aim(target: Vector3) {
      mount.computeWorldMatrix(true).invertToRef(inverse);
      Vector3.TransformCoordinatesToRef(target, inverse, sample);
      sample.subtractInPlace(pivot.position);
      const x = Vector3.Dot(sample, right),
        z = Vector3.Dot(sample, forward);
      Quaternion.RotationAxisToRef(up, Math.atan2(x, z), rotation);
      Quaternion.RotationAxisToRef(
        right,
        -Math.atan2(Vector3.Dot(sample, up), Math.hypot(x, z)),
        pitch,
      );
      rotation.multiplyInPlace(pitch);
    },
    muzzle(out: Vector3) {
      Vector3.TransformCoordinatesToRef(localMuzzle, gun.computeWorldMatrix(true), out);
      return out;
    },
  };
}
