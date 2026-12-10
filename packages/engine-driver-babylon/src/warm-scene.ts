import { MeshBuilder, type AbstractMesh, type Material, type Scene } from '@babylonjs/core';

/**
 * How long warming waits. A texture that failed to load never becomes ready, and a stage must not
 * wait on it forever: what is not ready by then compiles when it is first drawn.
 */
const warmLimitMs = 10_000;

function within(work: Promise<unknown>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    work,
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, warmLimitMs);
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * Compile every material of the scene and wait for its textures, so the first frame that shows
 * one does not stop to build its shader. A material on no mesh yet, such as a light kept for a
 * later cast, compiles on a hidden quad. Babylon keeps compiled shaders by their defines, so a
 * material made later with the same settings reuses one compiled here.
 */
export async function warmScene(scene: Scene) {
  if (scene.isDisposed) return;
  const bound = new Set<Material>();
  for (const mesh of scene.meshes) for (const material of meshMaterials(mesh)) bound.add(material);
  const loose = scene.materials.filter((material) => !bound.has(material));
  if (loose.length) {
    const probe = MeshBuilder.CreatePlane('warm probe', { size: 1 }, scene);
    probe.isPickable = false;
    probe.setEnabled(false);
    // Effects fade with their mesh's visibility; compile them as they are drawn.
    probe.visibility = 0.5;
    try {
      await within(Promise.all(loose.map((material) => compile(material, probe))));
    } finally {
      probe.dispose();
    }
  }
  // Every mesh, shown or not, compiles its material and waits for its textures here.
  if (!scene.isDisposed) await within(scene.whenReadyAsync());
}

/** Compile the materials of loaded model parts that are not in the scene, such as a container's. */
export async function warmMeshes(meshes: readonly AbstractMesh[]) {
  await within(
    Promise.all(
      meshes.flatMap((mesh) => meshMaterials(mesh).map((material) => compile(material, mesh))),
    ),
  );
}

function meshMaterials(mesh: AbstractMesh): Material[] {
  const material = mesh.material;
  if (!material) return [];
  const parts = 'subMaterials' in material ? (material.subMaterials as (Material | null)[]) : [];
  return parts.length ? parts.filter((part): part is Material => !!part) : [material];
}

async function compile(material: Material, mesh: AbstractMesh) {
  try {
    await material.forceCompilationAsync(mesh);
  } catch (error) {
    // A material that cannot compile here still compiles when it is first drawn.
    console.warn('Could not compile ahead', material.name, error);
  }
}
