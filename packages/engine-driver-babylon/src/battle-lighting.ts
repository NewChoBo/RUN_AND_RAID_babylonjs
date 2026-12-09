import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { ColorCurves } from '@babylonjs/core/Materials/colorCurves.js';
import { CubeTexture } from '@babylonjs/core';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline.js';
import type { Camera } from '@babylonjs/core/Cameras/camera.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { RenderOptions } from '@run-and-raid/engine-core/contract/options.ts';
import type { EnvironmentSpec } from '@run-and-raid/engine-core/contract/stage.ts';

/** The quality and strength a battle scene is lit and graded for. */
export type BattleLook = Pick<RenderOptions, 'quality' | 'strength' | 'debug'>;

/**
 * Subscribes to the quality and strength a scene is drawn with. It calls `apply` at once and on
 * every change, and returns how to stop.
 */
export type WatchBattleLook = (apply: (look: BattleLook) => void) => () => void;

export function createBattleLighting(
  scene: Scene,
  camera: Camera,
  { lighting: tuning, probe }: EnvironmentSpec,
) {
  const processing = scene.imageProcessingConfiguration;
  const curves = new ColorCurves();
  processing.colorCurves = curves;
  processing.colorCurvesEnabled = true;
  const fill = new HemisphericLight(
    'battle skylight',
    new Vector3(...tuning.fill.direction),
    scene,
  );
  fill.diffuse = new Color3(...tuning.fill.color);
  fill.groundColor = new Color3(...tuning.fill.ground);
  const sun = new DirectionalLight('battle sunlight', new Vector3(...tuning.sun.direction), scene);
  sun.diffuse = new Color3(...tuning.sun.color);
  const rim = new DirectionalLight('battle rim light', new Vector3(...tuning.rim.direction), scene);
  rim.diffuse = new Color3(...tuning.rim.color);
  rim.shadowEnabled = false;
  const caps = scene.getEngine().getCaps();
  const supportsHdr =
    (caps.textureHalfFloatRender && caps.textureHalfFloatLinearFiltering) ||
    (caps.textureFloatRender && caps.textureFloatLinearFiltering);
  let pipeline: DefaultRenderingPipeline | undefined;
  let probeReady: Promise<void> | undefined;
  let radiance: CubeTexture | undefined;
  let probeEnabled = false;
  function setProbe(enabled: boolean) {
    if (!probe || enabled === probeEnabled) return;
    probeEnabled = enabled;
    if (enabled && !probeReady) {
      probeReady = new Promise<void>((resolve) => {
        scene.onDisposeObservable.addOnce(() => resolve());
        const texture = new CubeTexture(probe.url, scene, {
          prefiltered: true,
          onLoad: () => {
            if (!scene.isDisposed) {
              radiance = texture;
              texture.level = probe.intensity;
              if (probeEnabled) scene.environmentTexture = texture;
            }
            resolve();
          },
          onError: () => {
            texture.dispose();
            probeReady = undefined;
            resolve();
          },
        });
      });
    }
    scene.environmentTexture = enabled && radiance ? radiance : null;
  }
  function setEffects({ quality, strength, debug }: BattleLook) {
    const enhanced = strength !== 'off';
    const switches = debug.split(',');
    setProbe(
      quality === 'high' && enhanced && switches.includes('trial-ibl') && !switches.includes('ibl'),
    );
    const levels = tuning.levels[strength];
    const postProcessing = enhanced && quality === 'high' && supportsHdr;
    if (!postProcessing && pipeline) {
      pipeline.dispose();
      pipeline = undefined;
      processing.applyByPostProcess = false;
    }
    curves.globalSaturation = levels.saturation;
    processing.contrast = levels.contrast;
    // Half a stop of exposure, independent of the tone curve, for the weak-preset comparison.
    const liftExposure =
      strength === 'weak' && switches.includes('trial-exposure') && !switches.includes('exposure');
    processing.exposure = levels.exposure * (liftExposure ? Math.SQRT2 : 1);
    processing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    // Compare the ACES shoulder at the current exposure without changing other grading.
    processing.toneMappingEnabled =
      !switches.includes('aces') &&
      (levels.toneMapping || (strength === 'weak' && switches.includes('trial-aces')));
    processing.vignetteStretch = tuning.vignette.stretch;
    processing.vignetteWeight = levels.vignetteWeight;
    processing.vignetteColor = new Color4(...tuning.vignette.color);
    processing.vignetteEnabled = postProcessing;
    fill.intensity = levels.fillIntensity;
    sun.intensity = levels.sunIntensity;
    rim.intensity = levels.rimIntensity;
    rim.setEnabled(enhanced && quality !== 'low');
    if (!postProcessing) return;
    const fxaa = switches.includes('trial-fxaa') && !switches.includes('fxaa');
    const samples =
      caps.maxMSAASamples >= 4 && switches.includes('trial-msaa4') && !switches.includes('msaa4')
        ? 4
        : 1;
    const rebuild = !pipeline || pipeline.fxaaEnabled !== fxaa || pipeline.samples !== samples;
    if (!pipeline) {
      pipeline = new DefaultRenderingPipeline(
        'battle post-processing',
        true,
        scene,
        [camera],
        false,
      );
      pipeline.bloomScale = tuning.bloom.scale;
      pipeline.bloomKernel = tuning.bloom.kernel;
      pipeline.bloomThreshold = tuning.bloom.threshold;
      pipeline.bloomEnabled = true;
    }
    pipeline.bloomWeight = levels.bloomWeight;
    if (rebuild) {
      // This pipeline builds manually. Apply both options before recreating its render targets.
      pipeline.fxaaEnabled = fxaa;
      pipeline.samples = samples;
      pipeline.prepare();
    }
  }
  return {
    sun,
    setEffects,
    get ready() {
      return probeReady;
    },
  };
}
