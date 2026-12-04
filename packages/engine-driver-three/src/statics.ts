import {
  BoxGeometry,
  BufferAttribute,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  type Scene,
} from 'three';
import type { StaticFrame } from '@run-and-raid/engine-core/contract/frame.ts';
import type {
  EnvironmentSpec,
  GroundSpec,
  InstancesSpec,
  StaticSpec,
} from '@run-and-raid/engine-core/contract/stage.ts';
import { threeX, threeYaw } from './game-coordinates.ts';

/**
 * Background and lights. Three draws no grading or shadow pass, so it lights with the levels of
 * the `off` strength at every setting.
 */
export function addEnvironment(scene: Scene, { background, lighting, fog }: EnvironmentSpec) {
  const { fill, sun, levels } = lighting;
  scene.background = new Color(background);
  const daylight = new DirectionalLight(new Color(...sun.color), 1.6 * levels.off.sunIntensity);
  daylight.position.set(threeX(-sun.direction[0]), -sun.direction[1], -sun.direction[2]);
  const sky = new HemisphereLight(
    new Color(...fill.color),
    new Color(...fill.ground),
    1.9 * levels.off.fillIntensity,
  );
  sky.position.set(threeX(fill.direction[0]), fill.direction[1], fill.direction[2]);
  scene.add(sky, daylight);
  if (!fog) return;
  const haze = new Fog(new Color(...fog.color), fog.start, fog.end);
  scene.fog = haze;
  /** Fog distances for a frame: its own, or the stage's. */
  return (distances: { readonly start: number; readonly end: number } = fog) => {
    haze.near = distances.start;
    haze.far = distances.end;
  };
}

async function addGround(scene: Scene, spec: GroundSpec, signal: AbortSignal) {
  const { size, subdivisions } = spec;
  const length = spec.length ?? size;
  const geometry = new PlaneGeometry(size, length, subdivisions, subdivisions).rotateX(
    -Math.PI / 2,
  );
  if (spec.vertexColors) {
    const positions = geometry.getAttribute('position');
    const colors = new Float32Array(3 * positions.count);
    const color = new Color();
    const index = (metres: number) => Math.round((metres / size + 0.5) * subdivisions);
    for (let vertex = 0; vertex < positions.count; vertex++) {
      const from =
        3 *
        (index(positions.getZ(vertex)) * (subdivisions + 1) +
          index(threeX(positions.getX(vertex))));
      color
        .setRGB(
          spec.vertexColors[from]!,
          spec.vertexColors[from + 1]!,
          spec.vertexColors[from + 2]!,
          SRGBColorSpace,
        )
        .toArray(colors, 3 * vertex);
    }
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
  }
  const material = new MeshLambertMaterial({ vertexColors: !!spec.vertexColors });
  if (spec.color) material.color.set(spec.color);
  signal.addEventListener(
    'abort',
    () => {
      geometry.dispose();
      material.map?.dispose();
      material.dispose();
    },
    { once: true },
  );
  if (spec.texture) {
    const texture = await new TextureLoader().loadAsync(spec.texture.url);
    if (signal.aborted) texture.dispose();
    signal.throwIfAborted();
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(spec.texture.repeat, (spec.texture.repeat * length) / size);
    texture.colorSpace = SRGBColorSpace;
    material.map = texture;
  }
  const mesh = new Mesh(geometry, material);
  mesh.name = spec.id;
  mesh.position.y = spec.y;
  scene.add(mesh);
  return mesh;
}

function addInstances(scene: Scene, spec: InstancesSpec, signal: AbortSignal) {
  const geometry = spec.mesh === 'box' ? new BoxGeometry(2, 2, 2) : new IcosahedronGeometry(1);
  const material = new MeshLambertMaterial({ color: spec.color });
  const mesh = new InstancedMesh(geometry, material, spec.items.length);
  mesh.name = spec.id;
  const place = new Object3D();
  for (const [index, { position, yaw, size }] of spec.items.entries()) {
    place.position.set(threeX(position.x), position.y, position.z);
    place.rotation.y = threeYaw(yaw);
    place.scale.set(size.x, size.y, size.z);
    place.updateMatrix();
    mesh.setMatrixAt(index, place.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  // The copies are placed around the origin and may stand anywhere once the static moves.
  mesh.frustumCulled = false;
  scene.add(mesh);
  signal.addEventListener(
    'abort',
    () => {
      geometry.dispose();
      material.dispose();
      mesh.dispose();
    },
    { once: true },
  );
  return mesh;
}

/** Build the statics. What it resolves to moves them for a frame. */
export async function addStatics(
  scene: Scene,
  statics: readonly StaticSpec[],
  signal: AbortSignal,
) {
  const built = await Promise.all(
    statics.map(async (spec) => ({
      id: spec.id,
      // Where the stage put it.
      y: spec.kind === 'ground' ? spec.y : 0,
      object:
        spec.kind === 'ground'
          ? await addGround(scene, spec, signal)
          : addInstances(scene, spec, signal),
    })),
  );
  const moved = new Set<(typeof built)[number]>();
  return (places: readonly StaticFrame[] = []) => {
    // A static a frame leaves out is back where the stage put it.
    for (const item of moved) item.object.position.set(0, item.y, 0);
    moved.clear();
    for (const { id, offset } of places) {
      const item = built.find((made) => made.id === id);
      if (!item) continue;
      item.object.position.set(threeX(offset.x), item.y + offset.y, offset.z);
      moved.add(item);
    }
  };
}
