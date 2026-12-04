import { RawTexture, Texture, type Scene } from '@babylonjs/core';
import { createBrushMaskPixels } from '@run-and-raid/engine-core/runtime/brush-mask.ts';
import { lightRoughnessLevel } from '@run-and-raid/engine-core/runtime/light-mask.ts';

const masks = new WeakMap<Scene, Map<string, RawTexture>>();

/**
 * The dry-brush opacity mask at a roughness, baked once for a scene. It repeats along U (the
 * direction of the stroke) and is clamped across it. `uvSet` is the mesh UV set that carries the
 * stroke's own coordinates when the first set is used by another texture.
 */
export function brushMaskTexture(scene: Scene, roughness: number, uvSet: 0 | 1 = 0) {
  const level = lightRoughnessLevel(roughness);
  let baked = masks.get(scene);
  if (!baked) {
    baked = new Map();
    masks.set(scene, baked);
    scene.onDisposeObservable.addOnce(() => masks.delete(scene));
  }
  const key = `${level}/${uvSet}`;
  let mask = baked.get(key);
  if (!mask) {
    const { width, height, pixels } = createBrushMaskPixels(level);
    mask = RawTexture.CreateRGBATexture(
      pixels,
      width,
      height,
      scene,
      true,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    // A ring far down the road is a few pixels wide: without smaller levels it would shimmer.
    mask.anisotropicFilteringLevel = 8;
    mask.name = 'brush mask ' + level;
    mask.wrapU = Texture.WRAP_ADDRESSMODE;
    mask.wrapV = Texture.CLAMP_ADDRESSMODE;
    mask.hasAlpha = true;
    mask.coordinatesIndex = uvSet;
    baked.set(key, mask);
  }
  return mask;
}
