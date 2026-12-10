import {
  addThinInstance,
  addToScene,
  createDirectionalLight,
  createHemisphericLight,
  createMeshFromData,
  createStandardMaterial,
  enableStandardVertexColors,
  flushThinInstances,
  loadTexture2D,
  type EngineContext,
  type Mesh,
  type SceneContext,
} from '@babylonjs/lite';
import type { StaticFrame } from '@run-and-raid/engine-core/contract/frame.ts';
import type {
  EnvironmentSpec,
  GroundSpec,
  InstancesSpec,
  StaticSpec,
} from '@run-and-raid/engine-core/contract/stage.ts';
import { srgbRgb } from './colors.ts';
import { rockArrays, shapeArrays } from './geometry.ts';

/**
 * Background, lights and fog. Lite draws no grading or shadow pass here, so it lights with the
 * levels of the `off` strength at every setting, as the Three driver does.
 */
export function addEnvironment(
  scene: SceneContext,
  { background, lighting, fog }: EnvironmentSpec,
) {
  const { fill, sun, levels } = lighting;
  const [r, g, b] = srgbRgb(background);
  scene.clearColor = { r, g, b, a: 1 };
  const sky = createHemisphericLight([...fill.direction], 1.1 * levels.off.fillIntensity);
  sky.diffuseColor = [...fill.color];
  sky.groundColor = [...fill.ground];
  const daylight = createDirectionalLight([...sun.direction], 1.4 * levels.off.sunIntensity);
  daylight.diffuse = [...sun.color];
  addToScene(scene, sky);
  addToScene(scene, daylight);
  if (!fog) return () => {};
  const haze = {
    mode: 3 as const,
    density: 0,
    start: fog.start,
    end: fog.end,
    color: [...fog.color] as [number, number, number],
  };
  scene.fog = haze;
  /** Fog distances for a frame: its own, or the stage's. */
  return (distances: { readonly start: number; readonly end: number } = fog) => {
    haze.start = distances.start;
    haze.end = distances.end;
  };
}

async function addGround(engine: EngineContext, scene: SceneContext, spec: GroundSpec) {
  const { size, subdivisions } = spec;
  const length = spec.length ?? size;
  const side = subdivisions + 1;
  const positions = new Float32Array(3 * side * side);
  const uvs = new Float32Array(2 * side * side);
  const colors = spec.vertexColors ? new Float32Array(4 * side * side) : undefined;
  for (let row = 0; row < side; row++)
    for (let column = 0; column < side; column++) {
      const vertex = row * side + column;
      positions.set(
        [
          (column / subdivisions - 0.5) * size,
          spec.heights?.[vertex] ?? 0,
          (row / subdivisions - 0.5) * length,
        ],
        3 * vertex,
      );
      uvs.set([column / subdivisions, row / subdivisions], 2 * vertex);
      if (colors && spec.vertexColors)
        colors.set([...spec.vertexColors.slice(3 * vertex, 3 * vertex + 3), 1], 4 * vertex);
    }
  const indices: number[] = [];
  for (let row = 0; row < subdivisions; row++)
    for (let column = 0; column < subdivisions; column++) {
      const a = row * side + column;
      indices.push(a, a + side, a + 1, a + 1, a + side, a + side + 1);
    }
  // Light the slopes the heights make.
  const normals = new Float32Array(positions.length);
  for (let at = 0; at < indices.length; at += 3) {
    const [a, b, c] = [indices[at]!, indices[at + 1]!, indices[at + 2]!];
    const p = (index: number, axis: number) => positions[3 * index + axis]!;
    const u = [0, 1, 2].map((axis) => p(b, axis) - p(a, axis));
    const v = [0, 1, 2].map((axis) => p(c, axis) - p(a, axis));
    const n = [
      u[1]! * v[2]! - u[2]! * v[1]!,
      u[2]! * v[0]! - u[0]! * v[2]!,
      u[0]! * v[1]! - u[1]! * v[0]!,
    ];
    for (const index of [a, b, c])
      for (let axis = 0; axis < 3; axis++) normals[3 * index + axis]! += n[axis]!;
  }
  for (let index = 0; index < side * side; index++) {
    const n = normals.subarray(3 * index, 3 * index + 3);
    const length = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
    // Face normals point down for this winding in a left-handed space: turn them up.
    const sign = n[1]! < 0 ? -1 : 1;
    for (let axis = 0; axis < 3; axis++) n[axis] = (sign * n[axis]!) / length;
  }
  if (colors) enableStandardVertexColors();
  const mesh = createMeshFromData(
    engine,
    spec.id,
    positions,
    normals,
    Uint32Array.from(indices),
    uvs,
    undefined,
    undefined,
    colors,
  );
  const material = createStandardMaterial();
  material.backFaceCulling = false;
  material.specularColor = [0, 0, 0];
  if (spec.color) material.diffuseColor = srgbRgb(spec.color);
  if (spec.texture) {
    material.diffuseTexture = await loadTexture2D(
      engine,
      new URL(spec.texture.url, document.baseURI).href,
      {
        addressModeU: 'repeat',
        addressModeV: 'repeat',
      },
    );
    material.uvScale = [spec.texture.repeat, (spec.texture.repeat * length) / size];
  }
  mesh.material = material;
  mesh.receiveShadows = spec.receiveShadows;
  mesh.position.set(spec.center?.x ?? 0, spec.y, spec.center?.z ?? 0);
  addToScene(scene, mesh);
  return mesh;
}

function addInstances(engine: EngineContext, scene: SceneContext, spec: InstancesSpec) {
  // Rocks and boxes fill two units on each side before they scale by their half extents.
  const { positions, normals, indices, uvs } =
    spec.mesh === 'box' ? shapeArrays('box') : rockArrays();
  const doubled = positions.map((value) => 2 * value);
  const mesh = createMeshFromData(engine, spec.id, doubled, normals, indices, uvs);
  const material = createStandardMaterial();
  material.diffuseColor = srgbRgb(spec.color);
  material.specularColor = [0, 0, 0];
  material.backFaceCulling = false;
  mesh.material = material;
  for (const { position, yaw, size } of spec.items) {
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    // Scale, then turn about Y, then move: Babylon's row-vector order.
    addThinInstance(
      mesh,
      new Float32Array([
        size.x * c,
        0,
        -size.x * s,
        0,
        0,
        size.y,
        0,
        0,
        size.z * s,
        0,
        size.z * c,
        0,
        position.x,
        position.y,
        position.z,
        1,
      ]) as never,
    );
  }
  flushThinInstances(mesh);
  addToScene(scene, mesh);
  return mesh;
}

/** Build the statics. What it resolves to moves them for a frame. */
export async function addStatics(
  engine: EngineContext,
  scene: SceneContext,
  statics: readonly StaticSpec[],
) {
  const built: { id: string; x: number; y: number; z: number; mesh: Mesh }[] = await Promise.all(
    statics.map(async (spec) => ({
      id: spec.id,
      // Where the stage put it.
      x: spec.kind === 'ground' ? (spec.center?.x ?? 0) : 0,
      y: spec.kind === 'ground' ? spec.y : 0,
      z: spec.kind === 'ground' ? (spec.center?.z ?? 0) : 0,
      mesh:
        spec.kind === 'ground'
          ? await addGround(engine, scene, spec)
          : addInstances(engine, scene, spec),
    })),
  );
  const moved = new Set<(typeof built)[number]>();
  return (places: readonly StaticFrame[] = []) => {
    // A static a frame leaves out is back where the stage put it.
    for (const item of moved) item.mesh.position.set(item.x, item.y, item.z);
    moved.clear();
    for (const { id, offset } of places) {
      const item = built.find((made) => made.id === id);
      if (!item) continue;
      item.mesh.position.set(item.x + offset.x, item.y + offset.y, item.z + offset.z);
      moved.add(item);
    }
  };
}
