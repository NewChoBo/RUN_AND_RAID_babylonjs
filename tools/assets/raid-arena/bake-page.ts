// Runs in a page served by the Vite dev server: builds the course scenery and exports each model.
import { Engine, Scene, StandardMaterial, type Node } from '@babylonjs/core';
import { GLTF2Export } from '@babylonjs/serializers/glTF/2.0/index.js';
import { raidArenaPieces } from './arena-pieces.ts';

/**
 * Every baked model as base64 GLB bytes, by file name, and the linear diffuse colour of each lit
 * material by name, with whether it is matte.
 */
export async function bakeRaidArena() {
  const canvas = document.createElement('canvas');
  const engine = new Engine(canvas, false, { preserveDrawingBuffer: true });
  const scene = new Scene(engine);
  const pieces = raidArenaPieces(scene);
  await scene.whenReadyAsync();
  const files: Record<string, string> = {};
  for (const [name, meshes] of Object.entries(pieces)) {
    const keep = new Set<Node>(meshes);
    const glb = await GLTF2Export.GLBAsync(scene, name, {
      shouldExportNode: (node) => keep.has(node),
      exportUnusedUVs: false,
    });
    const blob = glb.files[name + '.glb'] as Blob;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000)
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    files[name + '.glb'] = btoa(binary);
  }
  const colors: Record<string, { diffuse: number[]; matte: boolean }> = {};
  for (const material of scene.materials)
    if (material instanceof StandardMaterial && !material.disableLighting)
      colors[material.name] = {
        diffuse: material.diffuseColor.toLinearSpace().asArray(),
        matte: Math.max(...material.specularColor.asArray()) < 0.05,
      };
  engine.dispose();
  return { files, colors };
}
