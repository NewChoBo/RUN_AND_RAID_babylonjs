import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import type { AssetContainer } from '@babylonjs/core/assetContainer.js';
import {
  CHARACTER_FINISH_MASKS,
  CHARACTER_HIGHLIGHT,
} from '../../../../content/raid/catalogs/character-finishes.ts';
import { characterMaterialTexture } from '../../../../content/raid/catalogs/texture-url.ts';
import { RAID_GRAPHICS_STRENGTH } from '../../../../content/raid/arena/course-lighting.ts';
import { observeGraphicsSettings } from '../../../browser/device/battle-settings.ts';

export function applyRaidCharacterFinishes(model: AssetContainer, outfit?: string) {
  const materials = model.materials.filter((material): material is PBRMaterial => {
    return material instanceof PBRMaterial && !material.unlit && !material.disableLighting;
  });
  for (const material of materials) {
    const mask = outfit && material.name === CHARACTER_FINISH_MASKS[outfit] ? outfit : undefined;
    observeCharacterFinish(material, mask);
  }
}

function observeCharacterFinish(material: PBRMaterial, outfit?: string) {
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
  const stop = observeGraphicsSettings(({ quality, strength }) => {
    amount = quality === 'low' ? 0 : RAID_GRAPHICS_STRENGTH[strength];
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
