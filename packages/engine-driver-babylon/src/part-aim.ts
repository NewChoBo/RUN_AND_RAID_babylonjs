import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import type { AssetContainer } from '@babylonjs/core/assetContainer.js';
import type { PartAim } from '@run-and-raid/engine-core/contract/frame.ts';
import type { ModelSpec } from '@run-and-raid/engine-core/contract/stage.ts';

/** The world matrix of a node as its ancestors stand now, not as the last render left them. */
function freshWorld(node: TransformNode) {
  const chain: TransformNode[] = [];
  for (let at: unknown = node; at instanceof TransformNode; at = at.parent) chain.unshift(at);
  for (const link of chain) link.computeWorldMatrix(true);
  return node.getWorldMatrix();
}

/**
 * Hang a rigid part from a pivot on its mount, so it can turn toward a point. The pivot stands at
 * the middle of the part's front face (its farthest vertices along the model's forward axis),
 * set back to the plane of the mount's origin. Bind it in the pose the model loaded in, with its
 * node unturned.
 */
function bindPart(part: TransformNode) {
  const mount = part.parent;
  if (!(mount instanceof TransformNode)) return;
  const world = freshWorld(part);
  const inverse = Matrix.Invert(freshWorld(mount));
  let front = part.getAbsolutePosition().clone();
  const positions =
    part instanceof AbstractMesh ? part.getVerticesData(VertexBuffer.PositionKind) : null;
  if (positions?.length) {
    const vertices: Vector3[] = [];
    let reach = -Infinity;
    for (let i = 0; i < positions.length; i += 3) {
      const vertex = Vector3.TransformCoordinates(Vector3.FromArray(positions, i), world);
      vertices.push(vertex);
      reach = Math.max(reach, vertex.z);
    }
    // Average the forward rim instead of taking a corner of a bounding box.
    const rim = vertices.filter((vertex) => reach - vertex.z <= 0.008);
    front = rim.reduce((sum, v) => sum.addInPlace(v), Vector3.Zero()).scaleInPlace(1 / rim.length);
  }
  const pivot = new TransformNode(part.name + ' aim', part.getScene());
  pivot.parent = mount;
  Vector3.TransformCoordinatesToRef(new Vector3(front.x, front.y, 0), inverse, pivot.position);
  part.parent = pivot;
  part.position.subtractInPlace(pivot.position);
  const turn = (pivot.rotationQuaternion = Quaternion.Identity());
  const up = Vector3.TransformNormal(Vector3.Up(), inverse).normalize();
  const forward = Vector3.TransformNormal(Vector3.Forward(), inverse).normalize();
  const right = Vector3.Cross(up, forward).normalize();
  const tip = Quaternion.Identity();
  const local = Vector3.Zero();
  return {
    aim(target: Vector3) {
      freshWorld(mount).invertToRef(inverse);
      Vector3.TransformCoordinatesToRef(target, inverse, local);
      local.subtractInPlace(pivot.position);
      const x = Vector3.Dot(local, right);
      const z = Vector3.Dot(local, forward);
      Quaternion.RotationAxisToRef(up, Math.atan2(x, z), turn);
      Quaternion.RotationAxisToRef(
        right,
        -Math.atan2(Vector3.Dot(local, up), Math.hypot(x, z)),
        tip,
      );
      turn.multiplyInPlace(tip);
    },
    rest() {
      turn.copyFromFloats(0, 0, 0, 1);
    },
  };
}

/**
 * The parts of a loaded model that `ModelSpec.aims` names, bound to turn. It returns what applies
 * a frame's aims after the pose: a part no aim names goes back to how the pose left it.
 */
export function createPartAims(container: AssetContainer, aims: ModelSpec['aims']) {
  const parts = new Map<string, NonNullable<ReturnType<typeof bindPart>>>();
  const nodes = [...container.meshes, ...container.transformNodes];
  for (const [name, pattern] of Object.entries(aims ?? {})) {
    const match = new RegExp(pattern);
    const part = nodes.find((node) => match.test(node.name));
    const bound = part && bindPart(part);
    if (bound) parts.set(name, bound);
  }
  if (!parts.size) return undefined;
  const target = Vector3.Zero();
  return (frame: readonly PartAim[] | undefined) => {
    for (const [name, part] of parts) {
      const aim = frame?.find((candidate) => candidate.part === name);
      if (!aim) {
        part.rest();
        continue;
      }
      target.set(aim.target.x, aim.target.y, aim.target.z);
      part.aim(target);
    }
  };
}
