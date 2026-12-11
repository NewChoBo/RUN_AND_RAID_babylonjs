import { getMeshTriangles, type Mesh, type SceneNode } from '@babylonjs/lite';
import type { PartAim } from '@run-and-raid/engine-core/contract/frame.ts';
import type { ModelSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import { transformPoint } from '@run-and-raid/engine-core/rig/matrix.ts';
import { aimPartTurn, bindPartAim, partFront } from '@run-and-raid/engine-core/rig/part-aim.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';

const isMesh = (node: SceneNode): node is Mesh => 'material' in node;

/**
 * Hang a rigid part from a pivot on its mount, so it can turn toward a point, as the Babylon
 * driver does (`rig/part-aim.ts`). A glTF node is a node of its own in Lite with its primitives as
 * child meshes; the part's vertices are those of its own primitives. Bind it in the pose the model
 * loaded in, with its root unturned at the origin.
 */
function bindPart(
  part: SceneNode,
  makeNode: (name: string) => SceneNode,
  setParent: (child: SceneNode, parent: SceneNode) => void,
) {
  const mount = part.parent;
  if (!mount || !('children' in mount)) return;
  const vertices: Vec3[] = [];
  for (const mesh of isMesh(part) ? [part] : part.children.filter(isMesh)) {
    const positions = getMeshTriangles(mesh)?.positions;
    if (!positions) continue;
    const world = mesh.worldMatrix;
    for (let i = 0; i < positions.length; i += 3)
      vertices.push(
        transformPoint(world, { x: positions[i]!, y: positions[i + 1]!, z: positions[i + 2]! }),
      );
  }
  const at = part.worldMatrix;
  const binding = bindPartAim(
    mount.worldMatrix,
    partFront(vertices) ?? { x: at[12]!, y: at[13]!, z: at[14]! },
  );
  if (!binding) return;
  const pivot = makeNode(part.name + ' aim');
  setParent(pivot, mount as SceneNode);
  pivot.position.set(binding.pivot.x, binding.pivot.y, binding.pivot.z);
  pivot.rotationQuaternion.set(0, 0, 0, 1);
  pivot.scaling.set(1, 1, 1);
  // Lite keeps the part where it stands as it joins the pivot.
  setParent(part, pivot);
  return {
    aim(target: Vec3) {
      const { x, y, z, w } = aimPartTurn(binding, mount.worldMatrix, target);
      pivot.rotationQuaternion.set(x, y, z, w);
    },
    rest() {
      pivot.rotationQuaternion.set(0, 0, 0, 1);
    },
  };
}

/**
 * The parts of a model copy that `ModelSpec.aims` names, bound to turn. The first node whose name
 * matches turns, nodes before meshes as Babylon finds a glTF node before a primitive. It returns
 * what applies a frame's aims after the pose: a part no aim names goes back to how the pose left
 * it.
 */
export function createPartAims(
  nodes: readonly SceneNode[],
  aims: ModelSpec['aims'],
  makeNode: (name: string) => SceneNode,
  setParent: (child: SceneNode, parent: SceneNode) => void,
) {
  const parts = new Map<string, NonNullable<ReturnType<typeof bindPart>>>();
  for (const [name, pattern] of Object.entries(aims ?? {})) {
    const match = new RegExp(pattern);
    const part =
      nodes.find((node) => !isMesh(node) && match.test(node.name)) ??
      nodes.find((node) => isMesh(node) && match.test(node.name));
    const bound = part && bindPart(part, makeNode, setParent);
    if (bound) parts.set(name, bound);
  }
  if (!parts.size) return undefined;
  return (frame: readonly PartAim[] | undefined) => {
    for (const [name, part] of parts) {
      const aim = frame?.find((candidate) => candidate.part === name);
      if (aim) part.aim(aim.target);
      else part.rest();
    }
  };
}
