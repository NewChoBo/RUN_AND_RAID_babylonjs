import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { ColorCurves } from '@babylonjs/core/Materials/colorCurves.js';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline.js';
import type { Camera } from '@babylonjs/core/Cameras/camera.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { graphicsStrengthScale, type GraphicsSettings } from '../../device/battle-settings.ts';
import {
  battleLightingLevels,
  type BattleLightingProfile,
} from '#presentation/rendering/battle-lighting-levels.ts';

export type { BattleLightingProfile };

export function createBattleLighting(scene: Scene, camera: Camera, tuning: BattleLightingProfile) {
  const processing = scene.imageProcessingConfiguration;
  const curves = new ColorCurves();
  processing.colorCurves = curves;
  processing.colorCurvesEnabled = true;
  const fill = new HemisphericLight(
    'battle skylight',
    new Vector3(...(tuning.fill.direction ?? [0, 1, 0])),
    scene,
  );
  fill.diffuse = new Color3(...tuning.fill.color);
  fill.groundColor = new Color3(...tuning.fill.ground);
  const sun = new DirectionalLight('battle sunlight', new Vector3(...tuning.sun.direction), scene);
  sun.diffuse = new Color3(...tuning.sun.color);
  const rim = new DirectionalLight(
    'battle rim light',
    new Vector3(...tuning.enhanced.rim.direction),
    scene,
  );
  rim.diffuse = new Color3(...tuning.enhanced.rim.color);
  rim.shadowEnabled = false;
  const caps = scene.getEngine().getCaps();
  const supportsHdr =
    (caps.textureHalfFloatRender && caps.textureHalfFloatLinearFiltering) ||
    (caps.textureFloatRender && caps.textureFloatLinearFiltering);
  let pipeline: DefaultRenderingPipeline | undefined;
  function setEffects({ quality, strength }: GraphicsSettings) {
    const amount = graphicsStrengthScale[strength];
    const levels = battleLightingLevels(tuning, amount);
    const postProcessing = amount > 0 && quality === 'high' && supportsHdr;
    if (!postProcessing && pipeline) {
      pipeline.dispose();
      pipeline = undefined;
      processing.applyByPostProcess = false;
    }
    curves.globalSaturation = levels.saturation;
    processing.contrast = levels.contrast;
    processing.exposure = levels.exposure;
    processing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    processing.toneMappingEnabled = strength === 'medium' || strength === 'strong';
    processing.vignetteStretch = tuning.enhanced.vignette.stretch;
    processing.vignetteWeight = levels.vignetteWeight;
    processing.vignetteColor = new Color4(...tuning.enhanced.vignette.color);
    processing.vignetteEnabled = postProcessing;
    fill.intensity = levels.fillIntensity;
    sun.intensity = levels.sunIntensity;
    rim.intensity = levels.rimIntensity;
    rim.setEnabled(amount > 0 && quality !== 'low');
    if (postProcessing && !pipeline) {
      pipeline = new DefaultRenderingPipeline(
        'battle post-processing',
        true,
        scene,
        [camera],
        false,
      );
      pipeline.bloomScale = tuning.enhanced.bloom.scale;
      pipeline.bloomKernel = tuning.enhanced.bloom.kernel;
      pipeline.bloomThreshold = tuning.enhanced.bloom.threshold;
      pipeline.bloomEnabled = true;
      pipeline.prepare();
    }
    if (pipeline) pipeline.bloomWeight = levels.bloomWeight;
  }
  return { sun, setEffects };
}
