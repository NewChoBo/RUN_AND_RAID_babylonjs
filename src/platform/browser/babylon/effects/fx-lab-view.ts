import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { Scene } from '@babylonjs/core/scene.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { AssetContainer } from '@babylonjs/core/assetContainer.js';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import type { BurstLightStyle } from '#content/combat/hero-fx/types.ts';
import { combatAttackEffect } from '#content/combat/attack-effects.ts';
import type { HealthChange } from '#game/combat/combat-state.ts';
import { sampleBurstLight } from '#presentation/combat/effects/burst-light.ts';
import { impactShape } from '#presentation/combat/effects/impact-shape.ts';
import { heroModelSource } from '../../assets/hero-model-source.ts';
import { fxLabSkill, type FxLabMotion } from '../../rendering/fx-lab-view.ts';
import { HERO_BODY_SCALE, HERO_RIG_SCALE } from '../actors/hero-appearance.ts';
import { ModelMotion } from '../actors/model-motion.ts';
import { placeSourceModel } from '../actors/source-model-size.ts';
import { createFlightLights } from './flight-lights.ts';
import { createEditableLight } from './light-sprite.ts';
import { createFlameMaterial } from './ignition.ts';
import { createHitEffects } from './hit-effects.ts';
import { createRenderRuntime } from '@run-and-raid/engine-driver-babylon/renderer.ts';
import { graphicsSettings } from '../../device/battle-settings.ts';
import { stageViewOptions } from '../../rendering/stage-options.ts';

export async function openFxLabView(canvas: HTMLCanvasElement, signal: AbortSignal) {
  const view = stageViewOptions();
  const { engine, runtime } = await createRenderRuntime(canvas, {
    capture: view.capture,
    api: view.api ?? graphicsSettings().api,
  });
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
  const target = new TransformNode('training dummy', scene);
  target.position.x = 1.2;
  const timber = stage.clone('training dummy timber');
  timber.emissiveColor.set(0.37, 0.23, 0.13);
  const straw = stage.clone('training dummy straw');
  straw.emissiveColor.set(0.75, 0.55, 0.28);
  const stand = MeshBuilder.CreateCylinder('dummy post', { diameter: 0.15, height: 1.8 }, scene);
  stand.parent = target;
  stand.position.y = 0.9;
  stand.material = timber;
  const bar = MeshBuilder.CreateBox(
    'dummy shoulder bar',
    { width: 1.32, height: 0.12, depth: 0.14 },
    scene,
  );
  bar.parent = target;
  bar.position.y = 1.22;
  bar.material = timber;
  const torso = MeshBuilder.CreateCapsule(
    'dummy straw torso',
    { height: 0.9, radius: 0.31 },
    scene,
  );
  torso.parent = target;
  torso.position.y = 1.02;
  torso.material = straw;
  const head = MeshBuilder.CreateSphere(
    'dummy straw head',
    { diameter: 0.45, segments: 10 },
    scene,
  );
  head.parent = target;
  head.position.y = 1.67;
  head.material = straw;
  const drawImpact = createHitEffects(scene, createFlameMaterial(scene));
  const lights = createFlightLights(scene, 'editable burst');
  const ink = createEditableLight(scene, () => redraw?.());
  let redraw: (() => void) | undefined;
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
      const duration = actor.motion.duration(clip);
      render();
      await scene.whenReadyAsync();
      motionSignal.throwIfAborted();
      return duration;
    },
    draw(
      style: BurstLightStyle,
      age: number,
      motionSeconds: number,
      atCaster: boolean,
      showImpact: boolean,
    ) {
      redraw = () => this.draw(style, age, motionSeconds, atCaster, showImpact);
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
      const skill = fxLabSkill(clip);
      const hero = actor?.hero ?? 'hammer';
      const hit: HealthChange | undefined =
        showImpact && actor && skill !== undefined
          ? {
              visual: combatAttackEffect(hero, skill).visual,
              skill,
              impact: 'heavy',
              tick: 0,
              from: 0,
              target: 1,
              amount: -25,
              elevation: 0,
              x: target.position.x,
              z: target.position.z,
            }
          : undefined;
      target.rotation.z =
        hit && impactShape(hit, hero) && age >= 0 ? -0.29 * Math.max(0, 1 - age / 7) : 0;
      drawImpact(
        {
          tick: age,
          result: null,
          combatants: [
            { hero, team: 0, heroView: {}, x: rig.position.x, z: rig.position.z },
            { hero: 'rend', team: 1, heroView: {}, x: target.position.x, z: target.position.z },
          ],
          healthChanges: hit ? [hit] : [],
        },
        0,
        0,
        false,
      );
      render();
    },
    dispose() {
      redraw = undefined;
      resize.disconnect();
      actor?.asset.dispose();
      runtime.dispose();
    },
  };
}
