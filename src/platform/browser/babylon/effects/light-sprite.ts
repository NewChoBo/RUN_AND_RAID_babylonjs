import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { lightBlend, type LightPattern, type LightStyle } from '@run-and-raid/engine-core/fx.ts';
import {
  createLightMaskPixels,
  lightRoughnessLevel,
} from '@run-and-raid/engine-core/runtime/light-mask.ts';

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
  // Most of these lie flat on the ground and are seen at a shallow angle.
  mask.anisotropicFilteringLevel = 8;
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

const sceneSprites = new WeakMap<
  Scene,
  Map<
    string,
    {
      texture: Texture;
      materials: Map<string, StandardMaterial>;
    }
  >
>();

function createSpriteTexture(scene: Scene, source: string, onLoad?: () => void) {
  const texture = new Texture(source, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE, onLoad);
  texture.hasAlpha = true;
  texture.wrapU = texture.wrapV = Texture.CLAMP_ADDRESSMODE;
  return texture;
}

/** A projectile can start loading its impact sprite while it is still in flight. */
export function prepareLightSprite(scene: Scene, source: string) {
  let sprites = sceneSprites.get(scene);
  if (!sprites) sceneSprites.set(scene, (sprites = new Map()));
  let sprite = sprites.get(source);
  if (!sprite) {
    sprite = { texture: createSpriteTexture(scene, source), materials: new Map() };
    sprites.set(source, sprite);
  }
  return sprite;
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
  mask: Texture,
  pattern: LightPattern,
  color: string,
  textured = false,
) {
  material.linkEmissiveWithDiffuse = textured;
  material.diffuseColor.setAll(textured ? 1 : 0);
  material.diffuseTexture = mask;
  material.alphaMode =
    lightBlend(pattern) === 'normal' ? Constants.ALPHA_COMBINE : Constants.ALPHA_ADD;
  material.emissiveColor.copyFrom(Color3.FromHexString(color));
}

/** Local soft light shared by casts, flying shots and impacts. Each mesh controls its own fade. */
export function lightSpriteMaterial(
  scene: Scene,
  color: string,
  shape: LightPattern = 'halo',
  roughness = 0,
  texture?: string,
) {
  const sprite = texture && prepareLightSprite(scene, texture);
  if (sprite && sprite.texture.isReady() && !sprite.texture.loadingError) {
    const key = shape + '/' + color;
    let material = sprite.materials.get(key);
    if (!material) {
      material = makeLightMaterial(scene, 'textured raid light');
      applyLight(material, sprite.texture, shape, color, true);
      sprite.materials.set(key, material);
    }
    return material;
  }
  const style = lightResources(scene, shape, roughness);
  let material = style.materials.get(color);
  if (material) return material;
  material = makeLightMaterial(scene, 'raid light ' + style.key + '/' + color);
  applyLight(material, style.mask, shape, color);
  style.materials.set(color, material);
  return material;
}

export function createEditableLight(scene: Scene, onTextureLoad?: () => void) {
  const material = makeLightMaterial(scene, 'editable raid light');
  let source: string | undefined;
  let sprite: Texture | undefined;
  return {
    material,
    update({ pattern, roughness = 0, color, texture }: LightStyle & { texture?: string }) {
      if (texture !== source) {
        sprite?.dispose();
        source = texture;
        sprite = texture ? createSpriteTexture(scene, texture, onTextureLoad) : undefined;
      }
      applyLight(
        material,
        sprite ?? lightResources(scene, pattern, roughness).mask,
        pattern,
        color,
        !!sprite,
      );
    },
  };
}
