import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import type { Scene } from '@babylonjs/core/scene.js';
// `Mesh.createInstance` needs the instanced mesh registered.
import '@babylonjs/core/Meshes/instancedMesh.js';
import type { StaticFrame } from '@run-and-raid/engine-core/contract/frame.ts';
import type {
  GroundSpec,
  InstancesSpec,
  StaticSpec,
} from '@run-and-raid/engine-core/contract/stage.ts';

function matte(scene: Scene, name: string, color?: string) {
  const material = new StandardMaterial(name, scene);
  if (color) material.diffuseColor = Color3.FromHexString(color);
  material.specularColor.setAll(0);
  return material;
}

/** Lift each vertex of a ground to its height and light the slopes it makes. */
function raise(
  ground: Mesh,
  heights: readonly number[],
  size: number,
  length: number,
  subdivisions: number,
) {
  const positions = ground.getVerticesData(VertexBuffer.PositionKind)!;
  const column = (metres: number) => Math.round((metres / size + 0.5) * subdivisions);
  const row = (metres: number) => Math.round((metres / length + 0.5) * subdivisions);
  for (let vertex = 0; vertex < positions.length; vertex += 3)
    positions[vertex + 1] =
      heights[row(positions[vertex + 2]!) * (subdivisions + 1) + column(positions[vertex]!)] ?? 0;
  ground.updateVerticesData(VertexBuffer.PositionKind, positions);
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, ground.getIndices()!, normals);
  ground.updateVerticesData(VertexBuffer.NormalKind, normals);
}

function addGround(scene: Scene, spec: GroundSpec, root: TransformNode) {
  const { size, subdivisions } = spec;
  const length = spec.length ?? size;
  const ground = MeshBuilder.CreateGround(
    spec.id,
    { width: size, height: length, subdivisions, updatable: !!spec.heights },
    scene,
  );
  ground.parent = root;
  const material = matte(scene, spec.id + ' surface', spec.color);
  if (spec.texture) {
    const texture = new Texture(spec.texture.url, scene);
    texture.uScale = spec.texture.repeat;
    texture.vScale = (spec.texture.repeat * length) / size;
    material.diffuseTexture = texture;
  }
  ground.material = material;
  ground.position.set(spec.center?.x ?? 0, spec.y, spec.center?.z ?? 0);
  ground.receiveShadows = spec.receiveShadows;
  ground.isPickable = false;
  if (spec.heights) raise(ground, spec.heights, size, length, subdivisions);
  if (!spec.vertexColors) return;
  const vertices = ground.getVerticesData(VertexBuffer.PositionKind)!;
  const index = (metres: number) => Math.round((metres / size + 0.5) * subdivisions);
  const colors: number[] = [];
  for (let vertex = 0; vertex < vertices.length; vertex += 3) {
    const from = 3 * (index(vertices[vertex + 2]!) * (subdivisions + 1) + index(vertices[vertex]!));
    colors.push(
      spec.vertexColors[from]!,
      spec.vertexColors[from + 1]!,
      spec.vertexColors[from + 2]!,
      1,
    );
  }
  ground.setVerticesData(VertexBuffer.ColorKind, colors);
}

function addInstances(scene: Scene, spec: InstancesSpec, root: TransformNode) {
  const source =
    spec.mesh === 'box'
      ? MeshBuilder.CreateBox(spec.id, { size: 2 }, scene)
      : MeshBuilder.CreateIcoSphere(spec.id, { radius: 1, subdivisions: 1 }, scene);
  source.material = matte(scene, spec.id + ' surface', spec.color);
  // Only the copies are drawn.
  source.isVisible = false;
  source.isPickable = false;
  for (const { position, yaw, size } of spec.items) {
    const copy = source.createInstance(spec.id + ' copy');
    copy.parent = root;
    copy.position.set(position.x, position.y, position.z);
    copy.scaling.set(size.x, size.y, size.z);
    copy.rotation.y = yaw;
    copy.isPickable = false;
  }
}

/** Build the statics. What it returns moves them for a frame. */
export function addStatics(scene: Scene, statics: readonly StaticSpec[]) {
  const roots = new Map<string, TransformNode>();
  for (const spec of statics) {
    const root = new TransformNode(spec.id + ' place', scene);
    roots.set(spec.id, root);
    if (spec.kind === 'ground') addGround(scene, spec, root);
    else addInstances(scene, spec, root);
  }
  const moved = new Set<TransformNode>();
  return (places: readonly StaticFrame[] = []) => {
    // A static a frame leaves out is back where the stage put it.
    for (const root of moved) root.position.setAll(0);
    moved.clear();
    for (const { id, offset } of places) {
      const root = roots.get(id);
      if (!root) continue;
      root.position.set(offset.x, offset.y, offset.z);
      moved.add(root);
    }
  };
}
