import {
  Color3,
  Constants,
  RawTexture,
  StandardMaterial,
  Texture,
  type Scene,
} from '@babylonjs/core';
import type { LightPattern } from '#engine-interface/fx.ts';
import { createLightMaskPixels, lightRoughnessLevel } from '#presentation/combat/light-mask.ts';

const sceneLights = new WeakMap<
  Scene,
  Map<string, { mask: RawTexture; materials: Map<string, StandardMaterial> }>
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

/** Local soft light shared by casts, flying shots and impacts. Each mesh controls its own fade. */
export function raidLightMaterial(
  scene: Scene,
  color: string,
  shape: LightPattern = 'halo',
  roughness = 0,
) {
  let lights = sceneLights.get(scene);
  if (!lights) {
    lights = new Map();
    sceneLights.set(scene, lights);
  }
  const level = lightRoughnessLevel(roughness);
  const key = level ? shape + '/' + level : shape;
  let style = lights.get(key);
  if (!style) {
    style = { mask: createMask(scene, shape, level), materials: new Map() };
    lights.set(key, style);
  }
  let material = style.materials.get(color);
  if (material) return material;
  material = new StandardMaterial('raid light ' + key + '/' + color, scene);
  material.diffuseTexture = style.mask;
  material.useAlphaFromDiffuseTexture = true;
  material.disableLighting = true;
  material.disableDepthWrite = true;
  material.backFaceCulling = false;
  material.diffuseColor = Color3.Black();
  material.emissiveColor = Color3.FromHexString(color);
  material.transparencyMode = StandardMaterial.MATERIAL_ALPHABLEND;
  material.alphaMode = shape === 'mist' ? Constants.ALPHA_COMBINE : Constants.ALPHA_ADD;
  style.materials.set(color, material);
  return material;
}
