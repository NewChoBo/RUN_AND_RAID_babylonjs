import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import type { AssetContainer } from '@babylonjs/core/assetContainer.js';
import {
  CHARACTER_FINISH_MASKS,
  CHARACTER_HIGHLIGHT,
} from '#content/characters/catalogs/character-finishes.ts';
import { characterMaterialTexture } from '#content/characters/catalogs/material-texture.ts';
import { graphicsStrengthScale } from '#engine-interface/contract/options.ts';
import type { BattleLook } from '../rendering/battle-lighting.ts';

/**
 * Subscribes to the quality and strength a scene is drawn with. It calls `apply` at once and on
 * every change, and returns how to stop.
 */
export type WatchBattleLook = (apply: (look: BattleLook) => void) => () => void;

export function applyCharacterFinishes(
  model: AssetContainer,
  outfit: string | undefined,
  watch: WatchBattleLook,
) {
  const materials = model.materials.filter((material): material is PBRMaterial => {
    return material instanceof PBRMaterial && !material.unlit && !material.disableLighting;
  });
  for (const material of materials) {
    const mask = outfit && material.name === CHARACTER_FINISH_MASKS[outfit] ? outfit : undefined;
    observeCharacterFinish(material, mask, watch);
  }
}

function observeCharacterFinish(
  material: PBRMaterial,
  outfit: string | undefined,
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
  const stop = watch(({ quality, strength }) => {
    amount = quality === 'low' ? 0 : graphicsStrengthScale[strength];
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
    material.specularIntensity =
      specularIntensity * (1 + (CHARACTER_HIGHLIGHT.intensity - 1) * amount);
    if (metallicTexture) return;
    if (mask && material.metallicTexture === mask) {
      material.metallic = amount;
      return;
    }
    if (roughness !== null) {
      const polished = Math.min(roughness, CHARACTER_HIGHLIGHT.fallbackRoughness);
      material.roughness = roughness + (polished - roughness) * amount;
    }
    if (mask || !outfit || !(base instanceof Texture)) return;
    const [hero, skin] = outfit.split('/');
    if (!hero || !skin) return;
    const texture = new Texture(characterMaterialTexture(hero, `${hero}-${skin}-orm.png`), scene, {
      gammaSpace: false,
      invertY: base.invertY,
    });
    mask = texture;
    texture.coordinatesIndex = base.coordinatesIndex;
    texture.wrapU = base.wrapU;
    texture.wrapV = base.wrapV;
    function attachMask() {
      if (mask !== texture || scene.isDisposed) return;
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
