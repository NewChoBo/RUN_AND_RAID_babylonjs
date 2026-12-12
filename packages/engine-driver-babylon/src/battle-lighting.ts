import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { ColorCurves } from '@babylonjs/core/Materials/colorCurves.js';
import { CubeTexture } from '@babylonjs/core/Materials/Textures/cubeTexture.js';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline.js';
import type { Camera } from '@babylonjs/core/Cameras/camera.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { GraphicsFeature, RenderOptions } from '@run-and-raid/engine-core/contract/options.ts';
import type { EnvironmentSpec } from '@run-and-raid/engine-core/contract/stage.ts';

/** The look features a battle scene is drawn with. */
export type BattleLook = Pick<RenderOptions, GraphicsFeature | 'debug'>;

/**
 * Subscribes to the look features a scene is drawn with. It calls `apply` at once and on
 * every change, and returns how to stop.
 */
export type WatchBattleLook = (apply: (look: BattleLook) => void) => () => void;

export function createBattleLighting(
  scene: Scene,
  camera: Camera,
  { lighting: tuning, probe, background }: EnvironmentSpec,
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
  /** The backdrop, sRGB as the stage gives it. */
  const backdrop = Color4.FromHexString(background + 'ff');
  function setEffects(look: BattleLook) {
    applyEffects(look);
    // Post-processing takes the frame as linear light and encodes it for the screen; the backdrop
    // goes in linear so that it comes out as the stage gave it, as the materials do.
    scene.clearColor = processing.applyByPostProcess ? backdrop.toLinearSpace() : backdrop.clone();
  }
  function applyEffects({
    grading,
    postProcessing: post,
    antialiasing,
    rimLight,
    debug,
  }: BattleLook) {
    const switches = debug.split(',');
    setProbe(post && switches.includes('trial-ibl') && !switches.includes('ibl'));
    const levels = tuning.levels[grading];
    // Rim light, bloom and vignette follow the grade, but a feature the player turned on still
    // shows without one.
    const accents = tuning.levels[grading === 'off' ? 'weak' : grading];
    const postProcessing = post && supportsHdr;
    curves.globalSaturation = levels.saturation;
    processing.contrast = levels.contrast;
    // Half a stop of exposure, independent of the tone curve, for the weak-preset comparison.
    const liftExposure =
      grading === 'weak' && switches.includes('trial-exposure') && !switches.includes('exposure');
    processing.exposure = levels.exposure * (liftExposure ? Math.SQRT2 : 1);
    processing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    // Compare the ACES shoulder at the current exposure without changing other grading.
    processing.toneMappingEnabled =
      !switches.includes('aces') &&
      (levels.toneMapping || (grading === 'weak' && switches.includes('trial-aces')));
    processing.vignetteStretch = tuning.vignette.stretch;
    processing.vignetteWeight = accents.vignetteWeight;
    processing.vignetteColor = new Color4(...tuning.vignette.color);
    processing.vignetteEnabled = postProcessing;
    fill.intensity = levels.fillIntensity;
    sun.intensity = levels.sunIntensity;
    rim.intensity = accents.rimIntensity;
    rim.setEnabled(rimLight);
    // The canvas has no antialiasing of its own: the pipeline draws the scene into a multisampled
    // buffer, with post-processing or for antialiasing alone.
    if (!postProcessing && !antialiasing) {
      if (pipeline) {
        pipeline.dispose();
        pipeline = undefined;
      }
      processing.applyByPostProcess = false;
      return;
    }
    const fxaa = postProcessing && switches.includes('trial-fxaa') && !switches.includes('fxaa');
    const samples = antialiasing ? Math.min(4, caps.maxMSAASamples) : 1;
    const rebuild =
      !pipeline ||
      pipeline.fxaaEnabled !== fxaa ||
      pipeline.samples !== samples ||
      pipeline.bloomEnabled !== postProcessing;
    if (!pipeline) {
      pipeline = new DefaultRenderingPipeline(
        'battle post-processing',
        supportsHdr,
        scene,
        [camera],
        false,
      );
      pipeline.bloomScale = tuning.bloom.scale;
      pipeline.bloomKernel = tuning.bloom.kernel;
      pipeline.bloomThreshold = tuning.bloom.threshold;
    }
    pipeline.bloomWeight = accents.bloomWeight;
    if (rebuild) {
      // This pipeline builds manually. Apply every option before recreating its render targets.
      // Its image processing stays on: switching it off switches off the scene's grading too.
      pipeline.bloomEnabled = postProcessing;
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
