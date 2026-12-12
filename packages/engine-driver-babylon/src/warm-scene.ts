import { Material } from '@babylonjs/core/Materials/material.js';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { Scene } from '@babylonjs/core/scene.js';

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
      // A light is often stretched on one axis, such as a hit's glint.
      await within(
        stretched(probe, () => Promise.all(loose.map((material) => compile(material, probe)))),
      );
    } finally {
      probe.dispose();
    }
  }
  // A hidden mesh, such as a decoy kept for a later cast, is skipped by the scene's readiness, so
  // each mesh compiles its own materials. Then the shown ones wait for their textures.
  if (!scene.isDisposed) await warmMeshes(scene.meshes.filter((mesh) => !mesh.isEnabled()));
  if (!scene.isDisposed) await within(scene.whenReadyAsync());
  if (!scene.isDisposed) await within(warmSeeThrough(scene.meshes));
}

/**
 * A model that fades, such as a hero leaving a decoy behind, blends its opaque and cut-out
 * materials while it is see-through (body-opacity.ts), and an effect blends while it fades out with
 * its mesh's visibility. Each is a shader of its own, and so is each stretched on one axis;
 * compile them now and put the mode and visibility back afterwards.
 */
async function warmSeeThrough(meshes: readonly AbstractMesh[]) {
  const done = new Set<Material>();
  for (const mesh of meshes)
    for (const material of meshMaterials(mesh)) {
      if (done.has(material)) continue;
      done.add(material);
      const mode = material.transparencyMode;
      const visibility = mesh.visibility;
      if (mode === Material.MATERIAL_OPAQUE)
        material.transparencyMode = Material.MATERIAL_ALPHABLEND;
      else if (mode === Material.MATERIAL_ALPHATEST)
        material.transparencyMode = Material.MATERIAL_ALPHATESTANDBLEND;
      else if (mode === null && visibility === 1) mesh.visibility = 0.5;
      try {
        await compile(material, mesh);
        await stretched(mesh, () => compile(material, mesh));
      } finally {
        material.transparencyMode = mode;
        mesh.visibility = visibility;
      }
    }
}

/**
 * An effect that stretches its mesh, such as a ring widened on one axis, lights it with a shader of
 * its own. Run `work` with the mesh stretched, then put its scale back.
 */
async function stretched(mesh: AbstractMesh, work: () => Promise<unknown>) {
  const scaling = mesh.scaling.clone();
  mesh.scaling.set(scaling.x * 2, scaling.y, scaling.z);
  mesh.computeWorldMatrix(true);
  try {
    if (mesh.nonUniformScaling) await work();
  } finally {
    mesh.scaling.copyFrom(scaling);
    mesh.computeWorldMatrix(true);
  }
}

/** Compile the materials of loaded model parts that are not in the scene, such as a container's. */
export async function warmMeshes(meshes: readonly AbstractMesh[]) {
  await within(
    Promise.all(
      meshes.flatMap((mesh) => meshMaterials(mesh).map((material) => compile(material, mesh))),
    ),
  );
  await within(warmSeeThrough(meshes));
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
