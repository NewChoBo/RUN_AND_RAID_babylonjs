import {
  Color3,
  Constants,
  RawTexture,
  StandardMaterial,
  Texture,
  type Scene,
} from '@babylonjs/core';
import type { LightPattern, LightStyle } from '#engine-interface/fx.ts';
import { createLightMaskPixels, lightRoughnessLevel } from '#presentation/combat/light-mask.ts';

const sceneLights = new WeakMap<
  Scene,
  Map<string, { key: string; mask: RawTexture; materials: Map<string, StandardMaterial> }>
>();

function createMask(scene: Scene, shape: LightPattern, roughness: number) {
  const { size, pixels } = createLightMaskPixels(shape, roughness);
  const mask = RawTexture.CreateRGBATexture(
    pixels,
    size,
    size,
    scene,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  mask.hasAlpha = true;
  mask.wrapU = mask.wrapV = Texture.CLAMP_ADDRESSMODE;
  return mask;
}

function lightResources(scene: Scene, shape: LightPattern, roughness: number) {
  let lights = sceneLights.get(scene);
  if (!lights) {
    lights = new Map();
    sceneLights.set(scene, lights);
  }
  const level = lightRoughnessLevel(roughness);
  const key = level ? shape + '/' + level : shape;
  let style = lights.get(key);
  if (!style) {
    style = { key, mask: createMask(scene, shape, level), materials: new Map() };
    lights.set(key, style);
  }
  return style;
}

function makeLightMaterial(scene: Scene, name: string) {
  const material = new StandardMaterial(name, scene);
  material.useAlphaFromDiffuseTexture = true;
  material.disableLighting = true;
  material.disableDepthWrite = true;
  material.backFaceCulling = false;
  material.diffuseColor = Color3.Black();
  material.transparencyMode = StandardMaterial.MATERIAL_ALPHABLEND;
  return material;
}

function applyLight(
  material: StandardMaterial,
  mask: RawTexture,
  pattern: LightPattern,
  color: string,
) {
  material.diffuseTexture = mask;
  material.alphaMode = pattern === 'mist' ? Constants.ALPHA_COMBINE : Constants.ALPHA_ADD;
  material.emissiveColor.copyFrom(Color3.FromHexString(color));
}

/** Local soft light shared by casts, flying shots and impacts. Each mesh controls its own fade. */
export function raidLightMaterial(
  scene: Scene,
  color: string,
  shape: LightPattern = 'halo',
  roughness = 0,
) {
  const style = lightResources(scene, shape, roughness);
  let material = style.materials.get(color);
  if (material) return material;
  material = makeLightMaterial(scene, 'raid light ' + style.key + '/' + color);
  applyLight(material, style.mask, shape, color);
  style.materials.set(color, material);
  return material;
}

export function createEditableRaidLight(scene: Scene) {
  const material = makeLightMaterial(scene, 'editable raid light');
  return {
    material,
    update({ pattern, roughness = 0, color }: LightStyle) {
      applyLight(material, lightResources(scene, pattern, roughness).mask, pattern, color);
    },
  };
}
