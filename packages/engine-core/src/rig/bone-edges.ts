import type { BoneEdge } from '../contract/report.ts';
import type { EdgeRequest } from '../contract/stage.ts';
import type { Vec3 } from '../vec3.ts';
import { transformPoint, type Mat4 } from './matrix.ts';

/**
 * A skinned body as its file binds it: positions in the mesh's bind space, three numbers a vertex,
 * and four joint indices and weights a vertex, strongest first.
 */
export interface SkinnedBody {
  readonly positions: ArrayLike<number>;
  readonly joints: ArrayLike<number>;
  readonly weights: ArrayLike<number>;
}

/** A joint of the body's skin: its index in `SkinnedBody.joints` and its inverse bind matrix. */
export interface SkinJoint {
  readonly index: number;
  readonly inverseBind: Mat4;
}

/**
 * The edges of the rigid parts `requests` ask for (`ModelSpec.edges`), in the space of each part's
 * bone, for `ModelReport.edges`. A part is the vertices bound to its bone alone (a first weight of
 * at least 0.99), so a wider hammer head or a shorter blade follows the equipped skin. Its tip is
 * the vertex farthest along the request's axis, and its inner end the vertex nearest
 * `innerFraction` of the way from the bone to the tip. A bone the skin lacks, with no part bound
 * to it, or whose part does not reach forward along the axis is left out.
 */
export function measureBoneEdges(
  body: SkinnedBody,
  jointOf: (bone: string) => SkinJoint | undefined,
  requests: readonly EdgeRequest[],
): Record<string, BoneEdge> {
  const { positions, joints, weights } = body;
  const edges: Record<string, BoneEdge> = {};
  for (const { bone, axis, innerFraction } of requests) {
    const joint = jointOf(bone);
    if (!joint) continue;
    const vertices: Vec3[] = [];
    let tip: Vec3 | undefined;
    for (let i = 0; i < positions.length / 3; i++) {
      if (joints[i * 4] !== joint.index || weights[i * 4]! < 0.99) continue;
      const point = transformPoint(joint.inverseBind, {
        x: positions[i * 3]!,
        y: positions[i * 3 + 1]!,
        z: positions[i * 3 + 2]!,
      });
      vertices.push(point);
      if (!tip || point[axis] > tip[axis]) tip = point;
    }
    if (!tip || tip[axis] <= 0) continue;
    const target = { x: tip.x * innerFraction, y: tip.y * innerFraction, z: tip.z * innerFraction };
    const distance = (point: Vec3) =>
      (point.x - target.x) ** 2 + (point.y - target.y) ** 2 + (point.z - target.z) ** 2;
    let inner = vertices[0]!;
    for (const point of vertices) if (distance(point) < distance(inner)) inner = point;
    edges[bone] = { inner, tip };
  }
  return edges;
}
