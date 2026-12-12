import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture.js';
import type { Material } from '@babylonjs/core/Materials/material.js';
import type { Scene } from '@babylonjs/core/scene.js';
import {
  CLASSIC_SURFACES_FINISH,
  type ClassicSurfaces,
} from '@run-and-raid/engine-core/contract/look.ts';
import { graphicsStrengthScale } from '@run-and-raid/engine-core/contract/options.ts';
import type { BabylonFinish } from './models.ts';

/** A material at or above this roughness was matte stone when it was baked. */
const matteRoughness = 0.9;
const matteSpecular = new Color3(0.04, 0.04, 0.03);

/**
 * The colour texture as a Standard material reads it. The glTF loader decodes colour textures to
 * linear light for metallic-roughness materials; a Standard material blends shown colours.
 */
function shownColours(scene: Scene, source: BaseTexture | null) {
  if (!(source instanceof Texture) || !source.url) return source;
  const texture = new Texture(source.url.replace(/^data:/, ''), scene, { invertY: false });
  texture.wrapU = source.wrapU;
  texture.wrapV = source.wrapV;
  texture.coordinatesIndex = source.coordinatesIndex;
  return texture;
}

/** The geometry whose vertex colours are shown colours already. Copies of a model share it. */
const shownGeometry = new WeakSet<object>();

/** Vertex colours as shown colours, the way a Standard material blends them. */
function showVertexColours(mesh: AbstractMesh) {
  if (!(mesh instanceof Mesh) || !mesh.geometry || shownGeometry.has(mesh.geometry)) return;
  shownGeometry.add(mesh.geometry);
  const colours = mesh.getVerticesData(VertexBuffer.ColorKind);
  if (!colours) return;
  const stride = colours.length / mesh.getTotalVertices();
  const shown = Float32Array.from(colours, (value, index) =>
    index % stride < 3 ? value ** (1 / 2.2) : value,
  );
  mesh.setVerticesData(VertexBuffer.ColorKind, shown, false, stride);
}

/**
 * Relight each lit metallic-roughness material of the model with a Standard material over the
 * same textures. Its relief follows the graphics strength and is left off at low quality.
 */
const finish: BabylonFinish = {
  prepare(model) {
    const { sheen } = model.spec.finish!.params as unknown as ClassicSurfaces;
    const classic = new Map<Material, StandardMaterial>();
    for (const mesh of model.container.meshes) {
      const source = mesh.material;
      if (!(source instanceof PBRMaterial) || source.unlit) continue;
      let material = classic.get(source);
      if (!material) {
        material = new StandardMaterial(source.name, model.scene);
        material.diffuseColor = source.albedoColor.toGammaSpace();
        material.diffuseTexture = shownColours(model.scene, source.albedoTexture);
        material.specularColor =
          (source.roughness ?? 1) >= matteRoughness
            ? matteSpecular.clone()
            : material.diffuseColor.scale(sheen);
        material.backFaceCulling = source.backFaceCulling;
        const relief = source.bumpTexture;
        if (relief) {
          material.invertNormalMapX = source.invertNormalMapX;
          material.invertNormalMapY = source.invertNormalMapY;
          const level = relief.level;
          const surface = material;
          model.watchLook(({ surfaceRelief }) => {
            const shown = surfaceRelief !== 'off';
            surface.bumpTexture = shown ? relief : null;
            relief.level = level * graphicsStrengthScale[surfaceRelief];
          });
        }
        classic.set(source, material);
        model.container.materials.push(material);
      }
      mesh.material = material;
      showVertexColours(mesh);
    }
    for (const source of classic.keys()) {
      model.container.materials.splice(model.container.materials.indexOf(source), 1);
      source.dispose(false, false);
    }
  },
};

/** Registered by every Babylon driver. */
export const classicSurfacesFinish = [CLASSIC_SURFACES_FINISH, finish] as const;
