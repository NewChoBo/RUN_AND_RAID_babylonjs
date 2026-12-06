import { RawTexture, Texture, type Scene } from '@babylonjs/core';
import type { SwordStroke } from '#content/combat/hero-fx/types.ts';
import { swordStrokePixels } from '#presentation/combat/effects/motion/sword-stroke-mask.ts';

export function createSwordStrokeTexture(scene: Scene, stroke: SwordStroke) {
  const { width, rgba } = swordStrokePixels(stroke);
  const texture = RawTexture.CreateRGBATexture(
    rgba,
    width,
    1,
    scene,
    false,
    false,
    Texture.BILINEAR_SAMPLINGMODE,
  );
  texture.name = stroke.name + ' blade ink';
  texture.wrapU = Texture.CLAMP_ADDRESSMODE;
  texture.hasAlpha = true;
  return texture;
}
