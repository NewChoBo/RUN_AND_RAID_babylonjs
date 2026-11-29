import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { ColorCurves } from '@babylonjs/core/Materials/colorCurves.js';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline.js';
import type { Camera } from '@babylonjs/core/Cameras/camera.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { GraphicsSettings } from '../../../browser/device/battle-settings.ts';
import {
  RAID_COURSE_LIGHTING as tuning,
  RAID_GRAPHICS_STRENGTH,
} from '../../../../content/raid/arena/course-lighting.ts';

export function createRaidCourseLook(scene: Scene, camera: Camera) {
  const processing = scene.imageProcessingConfiguration;
  const curves = new ColorCurves();
  processing.colorCurves = curves;
  processing.colorCurvesEnabled = true;
  const fill = new HemisphericLight('canyon skylight', Vector3.Up(), scene);
  fill.diffuse = new Color3(...tuning.fill.color);
  fill.groundColor = new Color3(...tuning.fill.ground);
  const sun = new DirectionalLight('low warm sidelight', new Vector3(0.55, -0.9, 0.32), scene);
  sun.diffuse = new Color3(...tuning.sun.color);
  const rim = new DirectionalLight(
    'cool canyon rim',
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
    const amount = RAID_GRAPHICS_STRENGTH[strength];
    const blend = (base: number, enhanced: number) => base + (enhanced - base) * amount;
    const postProcessing = amount > 0 && quality === 'high' && supportsHdr;
    if (!postProcessing && pipeline) {
      pipeline.dispose();
      pipeline = undefined;
      processing.applyByPostProcess = false;
    }
    curves.globalSaturation = blend(tuning.saturation, tuning.enhanced.saturation);
    processing.contrast = blend(tuning.contrast, tuning.enhanced.contrast);
    processing.exposure = blend(1, tuning.enhanced.exposure);
    processing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    processing.toneMappingEnabled = strength === 'medium' || strength === 'strong';
    processing.vignetteStretch = tuning.enhanced.vignette.stretch;
    processing.vignetteWeight = tuning.enhanced.vignette.weight * amount;
    processing.vignetteColor = new Color4(...tuning.enhanced.vignette.color);
    processing.vignetteEnabled = postProcessing;
    fill.intensity = blend(tuning.fill.intensity, tuning.enhanced.fillIntensity);
    sun.intensity = blend(tuning.sun.intensity, tuning.enhanced.sunIntensity);
    rim.intensity = tuning.enhanced.rim.intensity * amount;
    rim.setEnabled(amount > 0 && quality !== 'low');
    if (postProcessing && !pipeline) {
      pipeline = new DefaultRenderingPipeline('raid filmic look', true, scene, [camera], false);
      pipeline.bloomScale = tuning.enhanced.bloom.scale;
      pipeline.bloomKernel = tuning.enhanced.bloom.kernel;
      pipeline.bloomThreshold = tuning.enhanced.bloom.threshold;
      pipeline.bloomEnabled = true;
      pipeline.prepare();
    }
    if (pipeline) pipeline.bloomWeight = tuning.enhanced.bloom.weight * amount;
  }
  return { sun, setEffects };
}
