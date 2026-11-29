import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { ColorCurves } from '@babylonjs/core/Materials/colorCurves.js';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline.js';
import type { Camera } from '@babylonjs/core/Cameras/camera.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { GraphicsLevel } from '../../../browser/device/battle-settings.ts';
import { RAID_COURSE_LIGHTING as tuning } from '../../../../content/raid/arena/course-lighting.ts';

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
    new Vector3(...tuning.high.rim.direction),
    scene,
  );
  rim.diffuse = new Color3(...tuning.high.rim.color);
  rim.intensity = tuning.high.rim.intensity;
  rim.shadowEnabled = false;
  const caps = scene.getEngine().getCaps();
  const supportsHdr =
    (caps.textureHalfFloatRender && caps.textureHalfFloatLinearFiltering) ||
    (caps.textureFloatRender && caps.textureFloatLinearFiltering);
  let pipeline: DefaultRenderingPipeline | undefined;
  function setQuality(quality: GraphicsLevel) {
    const high = quality === 'high';
    if (!high && pipeline) {
      pipeline.dispose();
      pipeline = undefined;
      processing.applyByPostProcess = false;
    }
    const look = high ? tuning.high : tuning;
    curves.globalSaturation = look.saturation;
    processing.contrast = look.contrast;
    processing.exposure = high ? tuning.high.exposure : 1;
    processing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    processing.toneMappingEnabled = high;
    processing.vignetteStretch = tuning.high.vignette.stretch;
    processing.vignetteWeight = tuning.high.vignette.weight;
    processing.vignetteColor = new Color4(...tuning.high.vignette.color);
    processing.vignetteEnabled = high && supportsHdr;
    fill.intensity = high ? tuning.high.fillIntensity : tuning.fill.intensity;
    sun.intensity = high ? tuning.high.sunIntensity : tuning.sun.intensity;
    rim.setEnabled(high);
    if (high && supportsHdr && !pipeline) {
      pipeline = new DefaultRenderingPipeline('raid filmic look', true, scene, [camera], false);
      pipeline.bloomScale = tuning.high.bloom.scale;
      pipeline.bloomKernel = tuning.high.bloom.kernel;
      pipeline.bloomWeight = tuning.high.bloom.weight;
      pipeline.bloomThreshold = tuning.high.bloom.threshold;
      pipeline.bloomEnabled = true;
      pipeline.prepare();
    }
  }
  return { sun, setQuality };
}
