import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Scene } from '@babylonjs/core/scene.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
import type {
  Capabilities,
  EngineDriver,
  EngineStage,
} from '@run-and-raid/engine-core/contract/driver.ts';
import { graphicsFeatures } from '@run-and-raid/engine-core/contract/options.ts';
import type { AssetReport, ModelReport } from '@run-and-raid/engine-core/contract/report.ts';
import type { FogSpec, ModelSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { stageExtension } from '@run-and-raid/engine-core/runtime/extension.ts';
import { createBattleLighting, type BattleLook, type WatchBattleLook } from './battle-lighting.ts';
import { observeBattleResolution } from './battle-resolution.ts';
import { createRenderRuntime } from './renderer.ts';
import { babylonGraphics } from './graphics.ts';
import { createSceneCamera } from './scene-camera.ts';
import { characterSurfacesFinish } from './character-surfaces.ts';
import { classicSurfacesFinish } from './classic-surfaces.ts';
import { createSunShadows, type SunShadows } from './sun-shadows.ts';
import { createDrawPools } from './draws.ts';
import {
  loadModels,
  type BabylonFinish,
  type LoadedBabylonModel,
  type LoadedBabylonModels,
} from './models.ts';
import { addStatics } from './statics.ts';
import { warmScene } from './warm-scene.ts';
import type { EffectPlayer } from './effects/effect-player.ts';

/** Babylon objects of a running stage, for tools that work with Babylon itself. */
export interface BabylonStageHandles {
  readonly scene: Scene;
  readonly camera: FreeCamera;
  /** Present when the stage has sun shadows. */
  readonly shadows: SunShadows | undefined;
  /** A loaded model by its `ModelSpec.id`: the first of its instances. */
  model(id: string): LoadedBabylonModel | undefined;
  /** The model instance the last frame's node of this id shows. */
  node(id: number): LoadedBabylonModel | undefined;
}

declare module '@run-and-raid/engine-core/contract/driver.ts' {
  interface EngineExtensions {
    babylon: BabylonStageHandles;
  }
}

const vector = ({ x, y, z }: Vec3) => new Vector3(x, y, z);

/** Hand a model's meshes to the sun as `ModelSpec.shadows` asks. */
function castShadows(model: LoadedBabylonModel, shadows: SunShadows | undefined) {
  const mode = model.spec.shadows;
  if (mode === 'none') return;
  const meshes = model.container.meshes;
  if (mode === 'receive') {
    for (const mesh of meshes) if (mesh.getTotalVertices() > 0) mesh.receiveShadows = true;
    return;
  }
  shadows?.setShadowMeshes(model.parent, meshes);
  if (mode === 'cast') for (const mesh of meshes) mesh.receiveShadows = false;
}

export interface BabylonDriverOptions {
  /**
   * Where the Effekseer web runtime is served, ending in `/`. With it the driver plays authored
   * effects in that format, loading the runtime only when a stage warms one. Experimental.
   */
  readonly effekseer?: string;
}

/**
 * The Babylon stage driver. It places and poses models and draws primitives. A model's file is
 * loaded once and copied for each of its `ModelSpec.instances`; each instance is shown by one node.
 */
export function createBabylonDriver(
  driverOptions: BabylonDriverOptions = {},
): EngineDriver<HTMLCanvasElement> {
  const finishes: Readonly<Record<string, BabylonFinish>> = Object.fromEntries([
    classicSurfacesFinish,
    characterSurfacesFinish,
  ]);
  const capabilities: Capabilities = {
    finishes: Object.keys(finishes),
    poseLayers: true,
    ...babylonGraphics,
    ...(driverOptions.effekseer && { effects: ['effekseer'] }),
  };
  return {
    id: 'babylon',
    capabilities,
    async open(canvas, initial, signal) {
      signal.throwIfAborted();
      let options = initial;
      const { engine, runtime, api } = await createRenderRuntime(canvas, {
        fpsLimit: options.fpsLimit,
        capture: options.capture,
        api: options.api,
        // The battle lighting smooths edges in its own multisampled buffer, so it can switch
        // antialiasing during a match.
        antialias: false,
      });
      const scene = new Scene(engine);
      /** Plays authored effects once a warm has listed one. */
      let effects: Promise<EffectPlayer | undefined> | undefined;
      let player: EffectPlayer | undefined;
      function dispose() {
        signal.removeEventListener('abort', dispose);
        player?.dispose();
        runtime.dispose();
      }
      signal.addEventListener('abort', dispose, { once: true });
      if (signal.aborted) dispose();
      signal.throwIfAborted();
      // A stage answers aim and pick questions from the shared camera math, not from the scene.
      scene.preventDefaultOnPointerDown = false;
      scene.skipPointerMovePicking =
        scene.skipPointerDownPicking =
        scene.skipPointerUpPicking =
          true;
      const resolution = observeBattleResolution(canvas, engine, () => options.pixelRatio);
      const lookWatchers = new Set<(look: BattleLook) => void>();
      const watchLook: WatchBattleLook = (apply) => {
        apply(options);
        lookWatchers.add(apply);
        return () => lookWatchers.delete(apply);
      };

      let loaded:
        | {
            handles: BabylonStageHandles;
            setPose: ReturnType<typeof createSceneCamera>['setPose'];
            pools: ReturnType<typeof createDrawPools>;
            placeStatics: ReturnType<typeof addStatics>;
            shadows: SunShadows | undefined;
            fog: FogSpec | undefined;
          }
        | undefined;
      const models = new Map<
        string,
        { file: string; instances: readonly LoadedBabylonModel[]; dispose(): void }
      >();
      /** The latest file asked for under each model id. */
      const wanted = new Map<string, string>();
      /** The instance each node of the last frame shows. */
      const nodes = new Map<number, { model: string; instance: LoadedBabylonModel }>();
      /** A bone of the model a node of the last frame shows, by name. */
      const boneOf = (node: number, name: string) =>
        nodes.get(node)?.instance.container.transformNodes.find((bone) => bone.name === name);
      const handles = (camera: FreeCamera, shadows: SunShadows | undefined) => ({
        scene,
        camera,
        shadows,
        model: (id: string) => models.get(id)?.instances[0],
        node: (id: number) => nodes.get(id)?.instance,
      });

      /** Load one model under its id. A stage that is still loading passes its failure on. */
      async function addModel(
        spec: ModelSpec,
        shadows: SunShadows | undefined,
        tolerant: boolean,
      ): Promise<ModelReport | undefined> {
        const file = JSON.stringify(spec);
        wanted.set(spec.id, file);
        const held = models.get(spec.id);
        if (held?.file === file) return held.instances[0]!.report;
        const finish = spec.finish && finishes[spec.finish.key];
        let loaded: LoadedBabylonModels | undefined;
        try {
          loaded = await loadModels(
            scene,
            spec,
            finish,
            watchLook,
            () => signal.aborted,
            Math.max(1, spec.instances ?? 1),
          );
        } catch (error) {
          if (!tolerant) throw error;
        }
        const superseded = wanted.get(spec.id) !== file;
        if (!loaded || superseded || scene.isDisposed) {
          loaded?.dispose();
          // A later request for the id replaced this one while it loaded.
          return superseded ? models.get(spec.id)?.instances[0]?.report : undefined;
        }
        const previous = models.get(spec.id);
        if (previous) {
          for (const [id, node] of nodes) if (node.model === spec.id) nodes.delete(id);
          for (const instance of previous.instances) shadows?.setShadowMeshes(instance.parent);
          previous.dispose();
        }
        const instances = loaded.copies;
        models.set(spec.id, { file, instances, dispose: loaded.dispose });
        for (const instance of instances) {
          // Frames show a model by naming it; until then it stays out of sight.
          instance.node.setEnabled(false);
          castShadows(instance, shadows);
        }
        return instances[0]!.report;
      }
      async function addModels(
        specs: readonly ModelSpec[],
        shadows: SunShadows | undefined,
        tolerant: boolean,
      ) {
        const reports = await Promise.all(specs.map((spec) => addModel(spec, shadows, tolerant)));
        signal.throwIfAborted();
        const report: Record<string, ModelReport> = {};
        for (const [index, model] of reports.entries()) if (model) report[specs[index]!.id] = model;
        return report;
      }
      const stage: EngineStage = {
        ...runtime,
        api,
        dispose,
        async load(spec): Promise<AssetReport> {
          if (loaded) throw new Error('The stage has already loaded');
          const { environment } = spec;
          scene.clearColor = Color4.FromHexString(environment.background + 'ff');
          const { camera, setPose } = createSceneCamera(scene, 'stage camera', spec.lens, {
            x: 0,
            y: 10,
            z: -10,
          });
          const look = createBattleLighting(scene, camera, environment);
          const shadows =
            environment.shadow &&
            createSunShadows(look.sun, {
              ...environment.shadow,
              bounds: { min: vector(environment.shadow.min), max: vector(environment.shadow.max) },
              ...(environment.shadow.enhanced && {
                enhancedBounds: {
                  min: vector(environment.shadow.enhanced.min),
                  max: vector(environment.shadow.enhanced.max),
                },
              }),
            });
          if (environment.fog) {
            scene.fogMode = Scene.FOGMODE_LINEAR;
            scene.fogColor = new Color3(...environment.fog.color);
          }
          let contactEnabled = false;
          watchLook((settings) => {
            look.setEffects(settings);
            shadows?.setEnabled(settings.shadows !== 'off', settings.shadows === 'wide');
            const switches = settings.debug.split(',');
            // `fog` in the debug switches leaves the fog out, for comparison.
            if (environment.fog)
              scene.fogMode = switches.includes('fog') ? Scene.FOGMODE_NONE : Scene.FOGMODE_LINEAR;
            contactEnabled =
              settings.grading !== 'off' &&
              switches.includes('trial-contact') &&
              !switches.includes('contact');
          });
          const placeStatics = addStatics(scene, spec.statics);
          const [report] = await Promise.all([addModels(spec.models, shadows, false), look.ready]);
          // The light probe settles when the scene is disposed: stop before building on it.
          signal.throwIfAborted();
          loaded = {
            handles: handles(camera, shadows),
            setPose,
            pools: createDrawPools(scene, shadows, () => contactEnabled, boneOf),
            placeStatics,
            shadows,
            fog: environment.fog,
          };
          await loaded.pools.loadTextures(spec.textures ?? []);
          signal.throwIfAborted();
          // What the stage made so far compiles before the first frame.
          await warmScene(scene);
          signal.throwIfAborted();
          return { models: report };
        },
        async prepare(specs): Promise<AssetReport> {
          if (!loaded) throw new Error('The stage has not loaded');
          return { models: await addModels(specs, loaded.shadows, true) };
        },
        async warm(spec) {
          if (!loaded) throw new Error('The stage has not loaded');
          const { lights = [], textures = [], effects: listed = [] } = spec;
          await loaded.pools.loadTextures(textures);
          signal.throwIfAborted();
          const runtime = driverOptions.effekseer;
          if (runtime && listed.length) {
            effects ??= import('./effects/effect-player.ts')
              .then(({ createEffectPlayer }) =>
                createEffectPlayer(scene, runtime, api, () => options.debug),
              )
              .then(
                (made) => (player = made),
                (error: unknown) => {
                  // Frames draw each effect's fallback.
                  console.warn('Authored effects cannot play here', error);
                  return undefined;
                },
              );
            await (await effects)?.load(listed);
            signal.throwIfAborted();
          }
          loaded.pools.warm(lights);
          await warmScene(scene);
          signal.throwIfAborted();
        },
        present(frame) {
          if (!loaded || scene.isDisposed) return;
          loaded.setPose(frame.camera);
          loaded.placeStatics(frame.statics);
          const fog = frame.fog ?? loaded.fog;
          if (fog) {
            scene.fogStart = fog.start;
            scene.fogEnd = fog.end;
          }
          // A node keeps the instance it showed in the last frame; a new node takes a free one.
          const shown = new Set<LoadedBabylonModel>();
          for (const [id, held] of nodes) {
            const node = frame.nodes.find((next) => next.id === id);
            if (node?.model === held.model) shown.add(held.instance);
            else nodes.delete(id);
          }
          for (const node of frame.nodes) {
            let instance = nodes.get(node.id)?.instance;
            if (!instance) {
              instance = models.get(node.model)?.instances.find((free) => !shown.has(free));
              // The model has not loaded, or every instance of it is taken.
              if (!instance) continue;
              shown.add(instance);
              nodes.set(node.id, { model: node.model, instance });
            }
            const place = instance.node;
            place.setEnabled(node.visible);
            place.position.set(node.position.x, node.position.y, node.position.z);
            place.rotation.set(node.pitch ?? 0, node.yaw, node.roll ?? 0);
            place.scaling.setAll(node.scale ?? 1);
            if (node.pose) instance.pose(node.pose);
            instance.aim(node.aims);
            instance.look(node.tint, node.opacity ?? 1);
            instance.flash(node.flash);
            instance.shiftTextures(node.textureOffset?.u ?? 0, node.textureOffset?.v ?? 0);
          }
          // A frame is a full snapshot: an instance no node shows is out of sight.
          for (const { instances } of models.values())
            for (const instance of instances)
              if (!shown.has(instance)) instance.node.setEnabled(false);
          for (const draw of frame.draws)
            if (draw.kind !== 'effect') loaded.pools.draw(draw);
            else if (!player?.show(draw))
              for (const shown of draw.fallback) loaded.pools.draw(shown);
          loaded.pools.finish();
          player?.finish();
          // Outside the render loop a frame opens and closes itself: WebGPU submits its work only
          // when a frame ends.
          const looping = engine.activeRenderLoops.length > 0;
          if (!looping) engine.beginFrame();
          scene.render();
          if (!looping) engine.endFrame();
        },
        bonePoints(node, name, points) {
          const bone = boneOf(node, name);
          if (!bone?.isEnabled()) return;
          const world = bone.computeWorldMatrix(true);
          return points.map(({ x, y, z }) => {
            const point = Vector3.TransformCoordinates(new Vector3(x, y, z), world);
            return { x: point.x, y: point.y, z: point.z };
          });
        },
        setOptions(next) {
          const previous = options;
          options = { ...options, ...next };
          if (options.pixelRatio !== previous.pixelRatio) resolution.refresh();
          if (options.fpsLimit !== previous.fpsLimit) engine.maxFPS = options.fpsLimit ?? undefined;
          if (
            options.debug !== previous.debug ||
            graphicsFeatures.some((feature) => options[feature] !== previous[feature])
          )
            for (const apply of lookWatchers) apply(options);
        },
        extension: stageExtension('babylon', () => loaded?.handles),
      };
      return stage;
    },
  };
}
