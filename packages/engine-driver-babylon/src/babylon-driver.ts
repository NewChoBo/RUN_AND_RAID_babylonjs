import { Color4, Scene, Vector3, type FreeCamera } from '@babylonjs/core';
import type {
  Capabilities,
  EngineDriver,
  EngineStage,
} from '@run-and-raid/engine-core/contract/driver.ts';
import type { CustomDraw, Draw, Frame } from '@run-and-raid/engine-core/contract/frame.ts';
import type { RenderOptions } from '@run-and-raid/engine-core/contract/options.ts';
import type { AssetReport, ModelReport } from '@run-and-raid/engine-core/contract/report.ts';
import { stageExtension } from '@run-and-raid/engine-core/runtime/extension.ts';
import { createBattleLighting, type BattleLook, type WatchBattleLook } from './battle-lighting.ts';
import { observeBattleResolution } from './battle-resolution.ts';
import { createRenderRuntime } from './renderer.ts';
import { createSceneCamera } from './scene-camera.ts';
import { createSunShadows, type SunShadows } from './sun-shadows.ts';
import { createDrawPools } from './draws.ts';
import { loadModel, type BabylonFinish, type LoadedBabylonModel } from './models.ts';
import { addStatics } from './statics.ts';

/** Babylon objects of a running stage, for tools and custom draws that work with Babylon itself. */
export interface BabylonStageHandles {
  readonly scene: Scene;
  readonly camera: FreeCamera;
  /** Present when the stage has sun shadows. */
  readonly shadows: SunShadows | undefined;
  /** A loaded model by its `ModelSpec.id`. */
  model(id: string): LoadedBabylonModel | undefined;
}

declare module '@run-and-raid/engine-core/contract/driver.ts' {
  interface EngineExtensions {
    babylon: BabylonStageHandles;
  }
}

export interface BabylonCustomContext extends BabylonStageHandles {
  options(): RenderOptions;
  /** Subscribes to the quality and strength the stage draws with. */
  readonly watchLook: WatchBattleLook;
}

type BabylonCustomPainter = (draws: readonly CustomDraw[], frame: Frame) => void;

/**
 * Draws the custom draws of one key. It runs once per stage after the models have loaded, and
 * what it returns runs on every frame with that frame's draws of the key, which may be none.
 */
export type BabylonCustom = (
  context: BabylonCustomContext,
) => BabylonCustomPainter | Promise<BabylonCustomPainter>;

/** A custom draw with the `CustomDraw.key` it draws. */
export type BabylonCustomEntry = readonly [key: string, custom: BabylonCustom];
/** A model finish with the `ModelSpec.finish.key` it applies. */
export type BabylonFinishEntry = readonly [key: string, finish: BabylonFinish];

export interface BabylonDriverParts {
  readonly customs?: readonly BabylonCustomEntry[];
  readonly finishes?: readonly BabylonFinishEntry[];
}

/**
 * The Babylon stage driver. It places and poses models and draws primitives. A model is shown
 * by one node: the driver does not copy models yet.
 */
export function createBabylonDriver(
  parts: BabylonDriverParts = {},
): EngineDriver<HTMLCanvasElement> {
  const customs = Object.fromEntries(parts.customs ?? []);
  const finishes = Object.fromEntries(parts.finishes ?? []);
  const capabilities: Capabilities = {
    custom: Object.keys(customs),
    finishes: Object.keys(finishes),
    poseLayers: true,
    sameProcess: true,
  };
  return {
    id: 'babylon',
    capabilities,
    async open(canvas, initial, signal) {
      signal.throwIfAborted();
      let options = initial;
      const { engine, runtime } = await createRenderRuntime(canvas, {
        fpsLimit: options.fpsLimit,
        capture: options.capture,
        webgpu: options.debug.split(',').includes('webgpu'),
      });
      const scene = new Scene(engine);
      function dispose() {
        signal.removeEventListener('abort', dispose);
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
          }
        | undefined;
      const models = new Map<string, LoadedBabylonModel>();
      const painters = new Map<
        string,
        { draws: CustomDraw[]; paint: BabylonCustomPainter | undefined }
      >(Object.keys(customs).map((key) => [key, { draws: [], paint: undefined }]));

      function paint(draws: readonly Draw[]) {
        for (const draw of draws) {
          if (draw.kind !== 'custom') loaded!.pools.draw(draw);
          else {
            const custom = painters.get(draw.key);
            if (custom) custom.draws.push(draw);
            else paint(draw.fallback);
          }
        }
      }

      const stage: EngineStage = {
        ...runtime,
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
          const look = createBattleLighting(scene, camera, environment.lighting);
          const shadows =
            environment.shadow &&
            createSunShadows(look.sun, {
              ...environment.shadow,
              bounds: {
                min: new Vector3(
                  environment.shadow.min.x,
                  environment.shadow.min.y,
                  environment.shadow.min.z,
                ),
                max: new Vector3(
                  environment.shadow.max.x,
                  environment.shadow.max.y,
                  environment.shadow.max.z,
                ),
              },
            });
          watchLook((settings) => {
            look.setEffects(settings);
            shadows?.setEnabled(settings.quality === 'high', settings.strength === 'strong');
          });
          addStatics(scene, spec.statics);
          const report: Record<string, ModelReport> = {};
          const ready = await Promise.all(
            spec.models.map((model) =>
              loadModel(
                scene,
                model,
                model.finish && finishes[model.finish.key],
                watchLook,
                () => signal.aborted,
              ),
            ),
          );
          signal.throwIfAborted();
          for (const model of ready) {
            if (!model) continue;
            models.set(model.spec.id, model);
            report[model.spec.id] = model.report;
            // Frames show a model by naming it; until then it stays out of sight.
            model.node.setEnabled(false);
            shadows?.setShadowMeshes(model.parent, model.container.meshes);
          }
          const handles: BabylonStageHandles = {
            scene,
            camera,
            shadows,
            model: (id) => models.get(id),
          };
          const context: BabylonCustomContext = { ...handles, options: () => options, watchLook };
          await Promise.all(
            [...painters].map(async ([key, custom]) => {
              custom.paint = await customs[key]!(context);
            }),
          );
          signal.throwIfAborted();
          loaded = { handles, setPose, pools: createDrawPools(scene, shadows) };
          return { models: report };
        },
        present(frame) {
          if (!loaded || scene.isDisposed) return;
          loaded.setPose(frame.camera);
          // A frame is a full snapshot: a model no node names is not shown. One node shows a
          // model; this driver does not copy models yet.
          const shown = new Set<string>();
          for (const node of frame.nodes) {
            const model = models.get(node.model);
            if (!model || shown.has(node.model)) continue;
            shown.add(node.model);
            model.node.setEnabled(node.visible);
            model.node.position.set(node.position.x, node.position.y, node.position.z);
            model.node.rotation.set(node.pitch ?? 0, node.yaw, node.roll ?? 0);
            if (node.pose) model.pose(node.pose);
            model.look(node.tint, node.opacity ?? 1);
          }
          for (const [id, model] of models) if (!shown.has(id)) model.node.setEnabled(false);
          paint(frame.draws);
          for (const custom of painters.values()) {
            custom.paint?.(custom.draws, frame);
            custom.draws.length = 0;
          }
          loaded.pools.finish();
          scene.render();
        },
        setOptions(next) {
          const previous = options;
          options = { ...options, ...next };
          if (options.pixelRatio !== previous.pixelRatio) resolution.refresh();
          if (options.fpsLimit !== previous.fpsLimit) engine.maxFPS = options.fpsLimit ?? undefined;
          if (options.quality !== previous.quality || options.strength !== previous.strength)
            for (const apply of lookWatchers) apply(options);
        },
        extension: stageExtension('babylon', () => loaded?.handles),
      };
      return stage;
    },
  };
}
