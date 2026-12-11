import {
  decomposeMat4,
  getMeshTriangles,
  invertMat4,
  multiplyMat4,
  type Mat4,
  type Mesh,
  type SceneNode,
} from '@babylonjs/lite';
import type { SkinnedBody } from '@run-and-raid/engine-core/rig/bone-edges.ts';

const identity = Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1) as unknown as Mat4;

/**
 * Write a matrix into a node's position, rotation and scale. Lite folds a mirror into a negative
 * Y scale, which recomposes to the same matrix.
 */
export function placeNode(node: SceneNode, m: Mat4) {
  const { translation, rotation, scale } = decomposeMat4(m);
  node.position.set(translation.x, translation.y, translation.z);
  node.rotationQuaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
  node.scaling.set(scale.x, scale.y, scale.z);
}

/** One skin of a glTF file: its joints by name, in the order its skinned meshes index them. */
export interface SkinFile {
  readonly joints: readonly string[];
  /** Each joint's inverse bind matrix: from the mesh's bind space into the joint's own space. */
  readonly inverseBinds: readonly Mat4[];
  /** Each joint's bind matrix, the inverse of the above. */
  readonly binds: readonly Mat4[];
}

interface GltfJson {
  nodes?: { name?: string }[];
  skins?: { joints: number[]; inverseBindMatrices?: number }[];
  accessors?: {
    bufferView?: number;
    byteOffset?: number;
    componentType: number;
    count: number;
    type: string;
    sparse?: unknown;
  }[];
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }[];
  buffers?: { uri?: string }[];
  images?: { uri?: string }[];
}

/** The JSON and binary chunks of a GLB, or nothing for any other file. */
export function glbChunks(bytes: ArrayBuffer) {
  const view = new DataView(bytes);
  if (bytes.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67) return;
  const length = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, length))) as GltfJson;
  const next = 20 + length;
  const binary =
    bytes.byteLength >= next + 8 && view.getUint32(next + 4, true) === 0x004e4942
      ? new Uint8Array(bytes, next + 8, view.getUint32(next, true))
      : undefined;
  return { json, binary };
}

/**
 * The skins of a GLB, read from the file Lite loaded. Lite keeps each skinned mesh's posed skin
 * matrices (`mesh.skeleton.boneMatrices`) but not the inverse bind matrices that turn them back
 * into joints, so they come from the file. A skin whose matrices sit outside the file's own
 * buffer, or are stored in any form but plain floats, is left out.
 */
export function readSkins(bytes: ArrayBuffer): SkinFile[] {
  const chunks = glbChunks(bytes);
  if (!chunks) return [];
  const { json, binary } = chunks;
  const skins: SkinFile[] = [];
  for (const skin of json.skins ?? []) {
    const count = skin.joints.length;
    let data: Float32Array;
    if (skin.inverseBindMatrices === undefined) {
      data = new Float32Array(count * 16);
      for (let joint = 0; joint < count; joint++) data.set(identity, joint * 16);
    } else {
      const accessor = json.accessors?.[skin.inverseBindMatrices];
      const bufferView =
        accessor?.bufferView === undefined ? undefined : json.bufferViews?.[accessor.bufferView];
      if (
        !accessor ||
        !bufferView ||
        !binary ||
        accessor.sparse ||
        accessor.componentType !== 5126 ||
        accessor.type !== 'MAT4' ||
        accessor.count < count ||
        (bufferView.byteStride ?? 64) !== 64 ||
        bufferView.buffer !== 0 ||
        json.buffers?.[0]?.uri !== undefined
      )
        continue;
      const start = binary.byteOffset + (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
      // Copied, since the matrices need not sit on a four-byte boundary of the file.
      data = new Float32Array(binary.buffer.slice(start, start + count * 64));
    }
    const inverseBinds = Array.from(
      { length: count },
      (_, joint) => data.subarray(joint * 16, joint * 16 + 16) as unknown as Mat4,
    );
    skins.push({
      joints: skin.joints.map((node) => json.nodes?.[node]?.name ?? `bone_${node}`),
      inverseBinds,
      binds: inverseBinds.map((inverse) => invertMat4(inverse) ?? identity),
    });
  }
  return skins;
}

/** The skin of a skinned mesh: the first of the file's skins with as many joints as it has bones. */
export function skinOf(mesh: Mesh, skins: readonly SkinFile[]) {
  const count = mesh.skeleton?.boneCount;
  return count === undefined ? undefined : skins.find((skin) => skin.joints.length === count);
}

/** The bind-space positions, joints and weights of a skinned mesh, as Lite keeps them. */
export function skinnedBody(mesh: Mesh): SkinnedBody | undefined {
  const positions = getMeshTriangles(mesh)?.positions;
  const skeleton = mesh.skeleton;
  if (!positions || !skeleton) return;
  return { positions, joints: skeleton.joints, weights: skeleton.weights };
}

/** The joints of a model copy, posed. */
export interface BoneRig {
  /**
   * Where the named joint stands in the world as the last pose sampled: a matrix that carries
   * points in the joint's own space and units. Undefined when the model lacks the joint.
   */
  world(name: string): Mat4 | undefined;
  /**
   * Move what hangs on a joint without being skinned to it, such as a gun on a turret's body,
   * to where the pose put the joint.
   */
  follow(): void;
}

/**
 * Joints of a model copy, read from Lite's own skinning. A skinned mesh keeps the matrices its
 * pose sampled (`mesh.skeleton.boneMatrices`, from the mesh's bind space into its posed space), so
 * a joint stands at `mesh.worldMatrix × boneMatrix × bind`. This is the joint's node as the file
 * nests it, which Babylon's bone nodes match.
 *
 * Lite poses joints only for skinning and leaves their scene nodes at rest, so whatever a joint
 * carries that is not skinned would stay behind. Each such joint gets a node of its own between it
 * and what it carries, which `follow` moves to where the pose put the joint.
 */
export function createBoneRig(
  skins: readonly SkinFile[],
  meshes: readonly Mesh[],
  nodes: readonly SceneNode[],
  makeNode: (name: string) => SceneNode,
  setParent: (child: SceneNode, parent: SceneNode) => void,
): BoneRig | undefined {
  const joints = new Map<string, { mesh: Mesh; index: number; bind: Mat4 }>();
  for (const mesh of meshes) {
    const skin = skinOf(mesh, skins);
    if (!skin) continue;
    for (const [index, name] of skin.joints.entries())
      if (!joints.has(name)) joints.set(name, { mesh, index, bind: skin.binds[index]! });
  }
  if (!joints.size) return;
  function world(name: string) {
    const joint = joints.get(name);
    const posed = joint?.mesh.skeleton?.boneMatrices;
    if (!joint || !posed) return;
    const skinMatrix = posed.subarray(joint.index * 16, joint.index * 16 + 16) as unknown as Mat4;
    return multiplyMat4(multiplyMat4(joint.mesh.worldMatrix, skinMatrix), joint.bind);
  }

  // The joints' own scene nodes, outer ones first, so a carrier is placed under a moved parent.
  const isJoint = (node: SceneNode) => joints.has(node.name) && !('material' in node);
  const skinned = new Set<SceneNode>(meshes.filter((mesh) => mesh.skeleton));
  const depth = (node: SceneNode) => {
    let steps = 0;
    for (let at = node.parent; at && 'children' in at; at = (at as SceneNode).parent) steps++;
    return steps;
  };
  const carriers: { joint: string; node: SceneNode; carrier: SceneNode }[] = [];
  const seen = new Set<string>();
  for (const node of nodes.filter(isJoint).sort((a, b) => depth(a) - depth(b))) {
    if (seen.has(node.name)) continue;
    seen.add(node.name);
    const carried = node.children.filter((child) => !skinned.has(child) && !isJoint(child));
    if (!carried.length) continue;
    const carrier = makeNode(node.name + ' follow');
    setParent(carrier, node);
    // It starts where the joint stands, so what it carries keeps its place.
    placeNode(carrier, identity);
    for (const child of carried) setParent(child, carrier);
    carriers.push({ joint: node.name, node, carrier });
  }
  return {
    world,
    follow() {
      for (const { joint, node, carrier } of carriers) {
        const posed = world(joint);
        const rest = invertMat4(node.worldMatrix);
        if (posed && rest) placeNode(carrier, multiplyMat4(rest, posed));
      }
    },
  };
}
