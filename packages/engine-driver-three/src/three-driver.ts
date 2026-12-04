import { Scene, type Object3D, type PerspectiveCamera } from 'three';
import type {
  Capabilities,
  EngineDriver,
  EngineStage,
} from '@run-and-raid/engine-core/contract/driver.ts';
import type { CustomDraw, Draw, Frame } from '@run-and-raid/engine-core/contract/frame.ts';
import type { RenderOptions } from '@run-and-raid/engine-core/contract/options.ts';
import type { AssetReport, ModelReport } from '@run-and-raid/engine-core/contract/report.ts';
import { stageExtension } from '@run-and-raid/engine-core/runtime/extension.ts';
import { threeX, threeYaw } from './game-coordinates.ts';
import { createRenderRuntime } from './renderer.ts';
import { createSceneCamera } from './scene-camera.ts';
import { createDrawPools } from './draws.ts';
import { loadModel, type ThreeModel, type ThreeModelInstance } from './models.ts';
import { addEnvironment, addStatics } from './statics.ts';

/** Three objects of a running stage, for tools and custom draws that work with Three itself. */
export interface ThreeStageHandles {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  /** The root of the model a frame's node shows. */
  node(id: number): Object3D | undefined;
}

declare module '@run-and-raid/engine-core/contract/driver.ts' {
  interface EngineExtensions {
    three: ThreeStageHandles;
  }
}

export interface ThreeCustomContext extends ThreeStageHandles {
  /** Aborts when the stage is disposed. Release what the custom draw owns then. */
  readonly signal: AbortSignal;
  options(): RenderOptions;
}

/**
 * Draws the custom draws of one key. It runs once per stage, and what it returns runs on every
 * frame with that frame's draws of the key, which may be none.
 */
export type ThreeCustom = (
  context: ThreeCustomContext,
) => (draws: readonly CustomDraw[], frame: Frame) => void;

/** A custom draw with the `CustomDraw.key` it draws. */
export type ThreeCustomEntry = readonly [key: string, custom: ThreeCustom];

export function createThreeDriver(
  entries: readonly ThreeCustomEntry[] = [],
): EngineDriver<HTMLCanvasElement> {
  const customs = Object.fromEntries(entries);
  const capabilities: Capabilities = {
    custom: Object.keys(customs),
    finishes: [],
    poseLayers: true,
    sameProcess: true,
  };
  return {
    id: 'three',
    capabilities,
    async open(canvas, initial, stageSignal) {
      stageSignal.throwIfAborted();
      let options = initial;
      const controller = new AbortController();
      const { signal } = controller;
      const scene = new Scene();
      const { runtime, resize, render } = createRenderRuntime(canvas, {
        pixelRatio: () => options.pixelRatio,
        fpsLimit: () => options.fpsLimit,
        preserveDrawingBuffer: options.capture,
      });
      let disposed = false;
      function dispose() {
        if (disposed) return;
        disposed = true;
        stageSignal.removeEventListener('abort', dispose);
        controller.abort();
        runtime.dispose();
        scene.clear();
      }
      stageSignal.addEventListener('abort', dispose, { once: true });

      let view: ReturnType<typeof createSceneCamera> | undefined;
      const models = new Map<string, ThreeModel>();
      const nodes = new Map<number, { model: string; instance: ThreeModelInstance }>();
      const pools = createDrawPools(scene, canvas.ownerDocument, signal);
      const handles: ThreeStageHandles = {
        scene,
        get camera() {
          if (!view) throw new Error('The stage has not loaded');
          return view.camera;
        },
        node: (id) => nodes.get(id)?.instance.root,
      };
      const painters = new Map<
        string,
        { draws: CustomDraw[]; paint: ReturnType<ThreeCustom> | undefined }
      >(Object.keys(customs).map((key) => [key, { draws: [], paint: undefined }]));

      function paint(draws: readonly Draw[]) {
        for (const draw of draws) {
          if (draw.kind !== 'custom') pools.draw(draw);
          else {
            const custom = painters.get(draw.key);
            if (custom) custom.draws.push(draw);
            else paint(draw.fallback);
          }
        }
      }

      function nodeFor(id: number, model: string) {
        const shown = nodes.get(id);
        if (shown?.model === model) return shown.instance;
        shown?.instance.root.removeFromParent();
        const instance = models.get(model)?.instance();
        if (!instance) {
          nodes.delete(id);
          return;
        }
        scene.add(instance.root);
        nodes.set(id, { model, instance });
        return instance;
      }

      const stage: EngineStage = {
        ...runtime,
        dispose,
        async load(spec): Promise<AssetReport> {
          if (view) throw new Error('The stage has already loaded');
          view = createSceneCamera(spec.lens);
          addEnvironment(scene, spec.environment);
          const [loaded] = await Promise.all([
            Promise.all(spec.models.map((model) => loadModel(model, signal))),
            addStatics(scene, spec.statics, signal),
          ]);
          signal.throwIfAborted();
          const report: Record<string, ModelReport> = {};
          for (const [index, model] of loaded.entries()) {
            const { id } = spec.models[index]!;
            models.set(id, model);
            report[id] = model.report;
          }
          const context: ThreeCustomContext = {
            ...handles,
            camera: view.camera,
            signal,
            options: () => options,
          };
          for (const [key, custom] of painters) custom.paint = customs[key]!(context);
          return { models: report };
        },
        present(frame) {
          if (!view || disposed || !resize(view.camera)) return;
          view.setPose(frame.camera);
          const live = new Set<number>();
          for (const node of frame.nodes) {
            const instance = nodeFor(node.id, node.model);
            if (!instance) continue;
            live.add(node.id);
            const { root } = instance;
            root.visible = node.visible;
            root.position.set(threeX(node.position.x), node.position.y, node.position.z);
            // Mirroring X turns yaw and roll the other way and leaves pitch as it is.
            root.rotation.set(node.pitch ?? 0, threeYaw(node.yaw), -(node.roll ?? 0), 'YXZ');
            if (!node.visible) continue;
            if (node.pose) instance.pose(node.pose);
            instance.look(node.tint, node.opacity ?? 1);
          }
          // A frame is a full snapshot: a node it leaves out is not shown.
          for (const [id, { instance }] of nodes) if (!live.has(id)) instance.root.visible = false;
          paint(frame.draws);
          for (const custom of painters.values()) {
            custom.paint?.(custom.draws, frame);
            custom.draws.length = 0;
          }
          pools.finish();
          render(scene, view.camera);
        },
        setOptions(next) {
          options = { ...options, ...next };
        },
        extension: stageExtension('three', () => handles),
      };
      return stage;
    },
  };
}
