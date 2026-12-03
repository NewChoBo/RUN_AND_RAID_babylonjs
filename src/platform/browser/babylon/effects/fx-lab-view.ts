import {
  Color3,
  Color4,
  FreeCamera,
  HemisphericLight,
  LoadAssetContainerAsync,
  MeshBuilder,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
  type AssetContainer,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import type { BurstLightStyle } from '#content/combat/fx-palette.ts';
import { sampleBurstLight } from '#presentation/combat/burst-light.ts';
import { heroModelSource } from '../../assets/hero-model-source.ts';
import type { FxLabMotion } from '../../rendering/fx-lab-view.ts';
import { HERO_BODY_SCALE, HERO_RIG_SCALE } from '../actors/hero-appearance.ts';
import { ModelMotion } from '../actors/model-motion.ts';
import { placeSourceModel } from '../actors/source-model-size.ts';
import { createFlightLights } from './flight-lights.ts';
import { createEditableRaidLight } from './light-sprite.ts';
import { createRenderRuntime } from '../rendering/renderer.ts';

export async function openFxLabView(canvas: HTMLCanvasElement, signal: AbortSignal) {
  const { engine, runtime } = await createRenderRuntime(canvas);
  if (signal.aborted) {
    runtime.dispose();
    signal.throwIfAborted();
  }
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.07, 0.1, 0.13, 1);
  const camera = new FreeCamera('preview camera', new Vector3(0, 2.85, -5.4), scene);
  camera.setTarget(new Vector3(0, 1.1, 0));
  new HemisphericLight('preview lighting', new Vector3(-0.3, 1, -0.4), scene).intensity = 1.35;
  const rig = new TransformNode('preview motion rig', scene);
  rig.position.x = -1.2;
  rig.rotation.y = Math.PI * 0.6;
  rig.scaling.setAll(HERO_BODY_SCALE * HERO_RIG_SCALE);
  const ground = MeshBuilder.CreateGround('preview floor', { width: 50, height: 50 }, scene);
  const stage = new StandardMaterial('preview stage', scene);
  stage.diffuseColor = Color3.Black();
  stage.emissiveColor.set(0.09, 0.13, 0.16);
  stage.disableLighting = true;
  ground.material = stage;
  const target = MeshBuilder.CreateCapsule('preview target', { height: 1.8, radius: 0.32 }, scene);
  target.position.y = 0.9;
  target.position.x = 1.2;
  const dummy = stage.clone('preview target shade');
  dummy.emissiveColor.set(0.25, 0.33, 0.38);
  target.material = dummy;
  const lights = createFlightLights(scene, 'editable burst');
  const ink = createEditableRaidLight(scene);
  let lastStyle: BurstLightStyle | undefined;
  let actor: { hero: FxLabMotion['hero']; asset: AssetContainer; motion: ModelMotion } | undefined;
  let clip = '';
  function render() {
    engine.beginFrame();
    try {
      scene.render();
    } finally {
      engine.endFrame();
    }
  }
  const resize = new ResizeObserver(() => {
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    engine.resize();
    render();
  });
  resize.observe(canvas);
  return {
    async loadMotion(selection: FxLabMotion, motionSignal: AbortSignal) {
      motionSignal.throwIfAborted();
      if (actor?.hero !== selection.hero) {
        actor?.asset.dispose();
        actor = undefined;
        const source = heroModelSource(selection.hero);
        const asset = await LoadAssetContainerAsync(source.url, scene, {
          pluginOptions: { gltf: { animationStartMode: 0 } },
        });
        try {
          motionSignal.throwIfAborted();
          const motion = new ModelMotion(
            asset.animationGroups,
            asset.animationGroups
              .filter((group) => group.to > group.from)
              .map((group) => group.name),
            source.loop,
          );
          const root = asset.meshes[0]!;
          if (source.authored) placeSourceModel(root, source.outfitId);
          asset.addAllToScene();
          root.parent = rig;
          actor = { hero: selection.hero, asset, motion };
        } catch (error) {
          asset.dispose();
          throw error;
        }
      }
      clip = selection.clip;
      return actor.motion.duration(clip);
    },
    draw(style: BurstLightStyle, age: number, motionSeconds: number, atCaster: boolean) {
      const motion = actor?.motion;
      const duration = motion?.duration(clip) ?? 0;
      if (duration > 0) motion?.seek(clip, motionSeconds / duration, 0, false);
      const light = sampleBurstLight(style, age, false);
      if (light) {
        if (style !== lastStyle) {
          ink.update(style);
          lastStyle = style;
        }
        lights.draw(
          atCaster ? rig.position.x : target.position.x,
          1.35,
          -0.45,
          light.width,
          light.opacity,
          ink.material,
          {
            rotation: light.rotation,
          },
        );
      }
      lights.end();
      render();
    },
    dispose() {
      resize.disconnect();
      actor?.asset.dispose();
      runtime.dispose();
    },
  };
}
