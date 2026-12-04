import {
  Color3,
  MeshBuilder,
  StandardMaterial,
  Texture,
  VertexBuffer,
  type Scene,
} from '@babylonjs/core';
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

function addGround(scene: Scene, spec: GroundSpec) {
  const { size, subdivisions } = spec;
  const ground = MeshBuilder.CreateGround(
    spec.id,
    { width: size, height: size, subdivisions },
    scene,
  );
  const material = matte(scene, spec.id + ' surface', spec.color);
  if (spec.texture) {
    const texture = new Texture(spec.texture.url, scene);
    texture.uScale = texture.vScale = spec.texture.repeat;
    material.diffuseTexture = texture;
  }
  ground.material = material;
  ground.position.y = spec.y;
  ground.receiveShadows = spec.receiveShadows;
  ground.isPickable = false;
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

function addInstances(scene: Scene, spec: InstancesSpec) {
  const source = MeshBuilder.CreateIcoSphere(spec.id, { radius: 1, subdivisions: 1 }, scene);
  source.material = matte(scene, spec.id + ' surface', spec.color);
  // Only the copies are drawn.
  source.isVisible = false;
  source.isPickable = false;
  for (const { position, yaw, size } of spec.items) {
    const copy = source.createInstance(spec.id + ' copy');
    copy.position.set(position.x, position.y, position.z);
    copy.scaling.set(size.x, size.y, size.z);
    copy.rotation.y = yaw;
    copy.isPickable = false;
  }
}

export function addStatics(scene: Scene, statics: readonly StaticSpec[]) {
  for (const spec of statics)
    if (spec.kind === 'ground') addGround(scene, spec);
    else addInstances(scene, spec);
}
