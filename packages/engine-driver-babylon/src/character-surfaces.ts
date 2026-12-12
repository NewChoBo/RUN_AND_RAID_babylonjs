import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import {
  CHARACTER_SURFACES_FINISH,
  type CharacterSurfaces,
} from '@run-and-raid/engine-core/contract/look.ts';
import { graphicsStrengthScale } from '@run-and-raid/engine-core/contract/options.ts';
import type { WatchBattleLook } from './battle-lighting.ts';
import type { BabylonFinish } from './models.ts';

type Surface = CharacterSurfaces['surface'];

/**
 * Follow the `characterFinish` strength on one lit material: brighter highlights, lower roughness
 * and, on the material the mask names, the metal and roughness channels of the mask image.
 */
function followStrength(
  material: PBRMaterial,
  surface: Surface,
  masked: boolean,
  watch: WatchBattleLook,
) {
  const scene = material.getScene();
  const base = material.albedoTexture;
  const { metallic, roughness, metallicTexture, specularIntensity } = material;
  const channels = {
    useRoughnessFromMetallicTextureAlpha: material.useRoughnessFromMetallicTextureAlpha,
    useRoughnessFromMetallicTextureGreen: material.useRoughnessFromMetallicTextureGreen,
    useMetallnessFromMetallicTextureBlue: material.useMetallnessFromMetallicTextureBlue,
  };
  let mask: Texture | undefined;
  let amount = 0;
  const stop = watch(({ characterFinish }) => {
    amount = graphicsStrengthScale[characterFinish];
    if (!amount) {
      material.specularIntensity = specularIntensity;
      material.roughness = roughness;
      material.metallic = metallic;
      material.metallicTexture = metallicTexture;
      Object.assign(material, channels);
      mask?.dispose();
      mask = undefined;
      return;
    }
    material.specularIntensity = specularIntensity * (1 + (surface.highlight - 1) * amount);
    // A surface with metal channels of its own keeps them.
    if (metallicTexture) return;
    if (mask && material.metallicTexture === mask) {
      material.metallic = amount;
      return;
    }
    if (roughness !== null) {
      const polished = Math.min(roughness, surface.roughness);
      material.roughness = roughness + (polished - roughness) * amount;
    }
    if (mask || !masked || !surface.mask || !(base instanceof Texture)) return;
    const texture = new Texture(surface.mask.url, scene, {
      gammaSpace: false,
      invertY: base.invertY,
    });
    mask = texture;
    texture.coordinatesIndex = base.coordinatesIndex;
    texture.wrapU = base.wrapU;
    texture.wrapV = base.wrapV;
    function attachMask() {
      if (mask !== texture || scene.isDisposed) return;
      // glTF channels: roughness in green, metal in blue.
      material.useRoughnessFromMetallicTextureAlpha = false;
      material.useRoughnessFromMetallicTextureGreen = true;
      material.useMetallnessFromMetallicTextureBlue = true;
      material.metallic = amount;
      material.roughness = 1;
      material.metallicTexture = texture;
    }
    if (texture.isReady()) attachMask();
    else texture.onLoadObservable.addOnce(attachMask);
  });
  function dispose() {
    stop();
    mask?.dispose();
    mask = undefined;
  }
  const stopWithScene = scene.onDisposeObservable.addOnce(dispose);
  material.onDisposeObservable.addOnce(() => {
    scene.onDisposeObservable.remove(stopWithScene);
    dispose();
  });
}

/** The character look profile on every lit metallic-roughness material of the model. */
const finish: BabylonFinish = {
  prepare(model) {
    const { surface } = model.spec.finish!.params as unknown as CharacterSurfaces;
    if (!surface) return;
    for (const material of model.container.materials)
      if (material instanceof PBRMaterial && !material.unlit && !material.disableLighting)
        followStrength(
          material,
          surface,
          material.name === surface.mask?.material,
          model.watchLook,
        );
  },
};

/** Registered by every Babylon driver. */
export const characterSurfacesFinish = [CHARACTER_SURFACES_FINISH, finish] as const;
