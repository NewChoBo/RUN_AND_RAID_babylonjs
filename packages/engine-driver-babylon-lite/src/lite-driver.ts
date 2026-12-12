import {
  addToScene,
  createFreeCamera,
  createSceneContext,
  registerScene,
  type EngineContext,
  type FreeCamera,
  type SceneContext,
} from '@babylonjs/lite';
import type {
  Capabilities,
  EngineDriver,
  EngineStage,
} from '@run-and-raid/engine-core/contract/driver.ts';
import type { AssetReport, ModelReport } from '@run-and-raid/engine-core/contract/report.ts';
import type { ModelSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import { bonePoints } from '@run-and-raid/engine-core/rig/bone-space.ts';
import { stageExtension } from '@run-and-raid/engine-core/runtime/extension.ts';
import { meetsCapabilities } from '@run-and-raid/engine-core/runtime/stage-requirements.ts';
import { createDrawPools } from './draws.ts';
import { loadModel, type LiteModel, type LiteModelInstance } from './models.ts';
import { createRenderRuntime, liteAvailable } from './renderer.ts';
import { liteGraphics } from './graphics.ts';
import { addEnvironment, addStatics } from './statics.ts';

/** Lite objects of a running stage, for tools that work with Lite itself. */
export interface LiteStageHandles {
  readonly engine: EngineContext;
  readonly scene: SceneContext;
  readonly camera: FreeCamera;
}

declare module '@run-and-raid/engine-core/contract/driver.ts' {
  interface EngineExtensions {
    babylonLite: LiteStageHandles;
  }
}

/**
 * Draws the engine-core contract with Babylon Lite on WebGPU. It reads a model's joints from the
 * skin matrices Lite's mixer samples (`bones.ts`), for shapes on a `ShapeDraw.socket`, trail heads,
 * `bonePoints` and weapon edges, and turns the parts `NodeFrame.aims` names on pivots of its own.
 */
export function createBabylonLiteDriver(): EngineDriver<HTMLCanvasElement> {
  const capabilities: Capabilities = {
    finishes: [],
    poseLayers: true,
    ...liteGraphics,
  };
  return {
    id: 'babylon-lite',
    capabilities,
    available: async (requirements) =>
      meetsCapabilities(capabilities, requirements) && liteAvailable(),
    async open(canvas, initial, stageSignal) {
      stageSignal.throwIfAborted();
      let options = initial;
      const controller = new AbortController();
      const { signal } = controller;
      const { engine, runtime, resize, render } = await createRenderRuntime(canvas, {
        pixelRatio: () => options.pixelRatio,
        fpsLimit: () => options.fpsLimit,
      });
      let disposed = false;
      function dispose() {
        if (disposed) return;
        disposed = true;
        stageSignal.removeEventListener('abort', dispose);
        controller.abort();
        runtime.dispose();
      }
      if (stageSignal.aborted) {
        dispose();
        stageSignal.throwIfAborted();
      }
      stageSignal.addEventListener('abort', dispose, { once: true });

      const scene = createSceneContext(engine);
      let camera: FreeCamera | undefined;
      let setFog: ReturnType<typeof addEnvironment> | undefined;
      let placeStatics: Awaited<ReturnType<typeof addStatics>> | undefined;
      let pools: ReturnType<typeof createDrawPools> | undefined;
      const models = new Map<string, { model: LiteModel; file: string; spec: ModelSpec }>();
      /** The latest file asked for under each model id. */
      const wanted = new Map<string, string>();
      const nodes = new Map<number, { model: string; instance?: LiteModelInstance }>();
      /** A joint of the model a shown node of the last frame shows, posed. */
      const boneOf = (node: number, name: string) => nodes.get(node)?.instance?.bone(name);
      signal.addEventListener(
        'abort',
        () => {
          for (const { model } of models.values()) model.release();
        },
        { once: true },
      );

      /** Put a node's copy back with its model for the next node that shows it. */
      function leave(id: number) {
        const shown = nodes.get(id);
        if (!shown) return;
        nodes.delete(id);
        if (shown.instance) models.get(shown.model)?.model.give(shown.instance);
      }

      /** The copy a node shows. A copy that is still being made shows from a later frame. */
      function nodeFor(id: number, model: string) {
        const shown = nodes.get(id);
        if (shown?.model === model) return shown.instance;
        leave(id);
        const held = models.get(model);
        if (!held) return;
        const ready = held.model.take();
        const entry: { model: string; instance?: LiteModelInstance } = { model, instance: ready };
        nodes.set(id, entry);
        if (!ready)
          held.model
            .instance()
            .then((instance) => {
              if (signal.aborted || nodes.get(id) !== entry) held.model.give(instance);
              else entry.instance = instance;
            })
            .catch(() => {
              if (nodes.get(id) === entry) nodes.delete(id);
            });
        return ready;
      }

      /** Load one model under its id. A stage that is still loading passes its failure on. */
      async function addModel(spec: ModelSpec, tolerant: boolean) {
        const file = JSON.stringify(spec);
        wanted.set(spec.id, file);
        const held = models.get(spec.id);
        if (held?.file === file) return held.model.report;
        let model: LiteModel;
        try {
          model = await loadModel(engine, scene, spec, signal);
        } catch (error) {
          if (tolerant && !signal.aborted) return;
          throw error;
        }
        // A later request for the id replaced this one while it loaded.
        if (wanted.get(spec.id) !== file) {
          model.release();
          return models.get(spec.id)?.model.report;
        }
        const previous = models.get(spec.id);
        if (previous) {
          for (const [id, node] of nodes) {
            if (node.model !== spec.id) continue;
            node.instance?.release();
            nodes.delete(id);
          }
          previous.model.release();
        }
        models.set(spec.id, { model, file, spec });
        return model.report;
      }
      async function addModels(specs: readonly ModelSpec[], tolerant: boolean) {
        const reports = await Promise.all(specs.map((spec) => addModel(spec, tolerant)));
        signal.throwIfAborted();
        const report: Record<string, ModelReport> = {};
        for (const [index, model] of reports.entries()) if (model) report[specs[index]!.id] = model;
        return report;
      }

      const handles = (): LiteStageHandles | undefined => camera && { engine, scene, camera };

      const stage: EngineStage = {
        ...runtime,
        api: 'webgpu',
        dispose,
        async load(spec): Promise<AssetReport> {
          if (camera) throw new Error('The stage has already loaded');
          camera = createFreeCamera({ x: 0, y: 10, z: -10 }, { x: 0, y: 0, z: 0 });
          camera.fov = spec.lens.fov;
          camera.nearPlane = spec.lens.near;
          camera.farPlane = spec.lens.far;
          addToScene(scene, camera);
          scene.camera = camera;
          setFog = addEnvironment(scene, spec.environment);
          placeStatics = await addStatics(engine, scene, spec.statics);
          signal.throwIfAborted();
          pools = createDrawPools(engine, scene, canvas.ownerDocument, boneOf);
          await pools.loadTextures(spec.textures ?? []);
          signal.throwIfAborted();
          // Lite builds its pipelines here: everything above draws from the first frame.
          await registerScene(scene);
          signal.throwIfAborted();
          // Models join after, as the heroes a match prepares do: a scene registered with models
          // in it leaves skinned models added later in their bind pose.
          return { models: await addModels(spec.models, false) };
        },
        async prepare(specs): Promise<AssetReport> {
          if (!camera) throw new Error('The stage has not loaded');
          return { models: await addModels(specs, true) };
        },
        /** Load the images a match's inks will name. Lite compiles as frames ask. */
        async warm(spec) {
          if (!pools) throw new Error('The stage has not loaded');
          await pools.loadTextures(spec.textures ?? []);
          signal.throwIfAborted();
        },
        present(frame) {
          if (!camera || disposed || !resize()) return;
          camera.position.set(frame.camera.eye.x, frame.camera.eye.y, frame.camera.eye.z);
          camera.target.set(frame.camera.look.x, frame.camera.look.y, frame.camera.look.z);
          setFog?.(frame.fog);
          placeStatics?.(frame.statics);
          const live = new Set<number>();
          for (const node of frame.nodes) {
            const instance = nodeFor(node.id, node.model);
            live.add(node.id);
            if (!instance) continue;
            instance.show(node.visible);
            if (!node.visible) continue;
            instance.place(
              node.position.x,
              node.position.y,
              node.position.z,
              node.yaw,
              node.pitch ?? 0,
              node.roll ?? 0,
              node.scale ?? 1,
            );
            if (node.pose) instance.pose(node.pose);
            instance.aim(node.aims);
            instance.look(node.tint, node.opacity ?? 1, node.flash);
            instance.shiftTextures(node.textureOffset?.u ?? 0, node.textureOffset?.v ?? 0);
          }
          // A frame is a full snapshot: a node it leaves out is gone, and its copy waits for
          // the next node that shows the same model.
          // Deleting the entry being visited is safe in a Map's iteration.
          for (const id of nodes.keys()) if (!live.has(id)) leave(id);
          pools?.begin(frame.camera);
          // A model's parts are shapes on its bones, as frames hang shapes on them.
          for (const node of frame.nodes) {
            const parts = node.visible && models.get(node.model)?.spec.parts;
            if (!parts || !nodes.get(node.id)?.instance) continue;
            for (const part of parts)
              pools?.draw({
                kind: 'shape',
                shape: part.shape,
                center: part.center,
                size: part.size,
                yaw: part.yaw,
                pitch: part.pitch,
                roll: part.roll,
                ink: { color: part.color, opacity: node.opacity ?? 1 },
                socket: { node: node.id, bone: part.bone },
              });
          }
          for (const draw of frame.draws) pools?.draw(draw);
          pools?.finish();
          render();
        },
        bonePoints(node, name, points) {
          const world = boneOf(node, name);
          return world && bonePoints(world, points);
        },
        setOptions(next) {
          options = { ...options, ...next };
        },
        extension: stageExtension('babylonLite', handles),
      };
      return stage;
    },
  };
}
