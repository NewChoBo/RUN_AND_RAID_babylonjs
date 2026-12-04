import {
  LoadAssetContainerAsync,
  TransformNode,
  type AbstractMesh,
  type AssetContainer,
  type Scene,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import type { ClipReport, ModelReport } from '@run-and-raid/engine-core/contract/report.ts';
import type { ModelSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import type { WatchBattleLook } from './battle-lighting.ts';

/** A loaded model in the scene. Frames place `node`; everything else hangs under it. */
export interface BabylonModel {
  readonly spec: ModelSpec;
  readonly scene: Scene;
  readonly node: TransformNode;
  /** The root of the loaded asset. */
  readonly body: AbstractMesh;
  readonly container: AssetContainer;
  /** What the body hangs from: the node, or a rig a finish put in between. */
  parent: TransformNode;
  /** Subscribes to the quality and strength the stage draws with. */
  readonly watchLook: WatchBattleLook;
}

/**
 * A step registered for a `ModelSpec.finish.key`. `prepare` runs before the driver stands the
 * model on its node and measures it; `complete` runs after, for parts that do not count toward
 * the model's box.
 */
export interface BabylonFinish {
  prepare?(model: BabylonModel): void;
  complete?(model: BabylonModel): void;
}

export interface LoadedBabylonModel extends BabylonModel {
  readonly report: ModelReport;
}

function clipReport({ animationGroups }: AssetContainer, spec: ModelSpec) {
  const clips = new Map<string, number>();
  for (const group of animationGroups) {
    const rate = group.targetedAnimations[0]?.animation.framePerSecond;
    if (!rate || group.to <= group.from) continue;
    if (spec.takes && !spec.takes.includes(group.name)) continue;
    clips.set(group.name, (group.to - group.from) / rate);
  }
  for (const [name, take] of Object.entries(spec.aliases ?? {})) {
    const seconds = clips.get(take);
    if (seconds !== undefined && !clips.has(name)) clips.set(name, seconds);
  }
  return [...clips].map(([name, seconds]): ClipReport => ({ name, seconds }));
}

/**
 * Load a model, stand it on a node and measure it. The box is the model's meshes in their bind
 * pose after every scale above them, so a rig a finish adds counts.
 */
export async function loadModel(
  scene: Scene,
  spec: ModelSpec,
  finish: BabylonFinish | undefined,
  watchLook: WatchBattleLook,
  aborted: () => boolean,
): Promise<LoadedBabylonModel | undefined> {
  const container = await LoadAssetContainerAsync(spec.url, scene, {
    pluginOptions: { gltf: { animationStartMode: 0 } },
  });
  if (aborted() || scene.isDisposed) {
    container.dispose();
    return;
  }
  container.addAllToScene();
  const node = new TransformNode(spec.id + ' node', scene);
  const body = container.meshes[0]!;
  body.scaling.scaleInPlace(spec.scale);
  const model: BabylonModel = { spec, scene, node, body, container, parent: node, watchLook };
  finish?.prepare?.(model);
  const { min, max } = body.getHierarchyBoundingVectors(true);
  body.position.y -= min.y;
  body.parent = model.parent;
  model.parent.computeWorldMatrix(true);
  const scale = model.parent.absoluteScaling;
  const size = max.subtract(min);
  finish?.complete?.(model);
  for (const mesh of node.getChildMeshes()) mesh.isPickable = false;
  return {
    ...model,
    report: {
      clips: clipReport(container, spec),
      box: {
        foot: 0,
        head: size.y * scale.y,
        halfWidth: (size.x * scale.x) / 2,
        halfDepth: (size.z * scale.z) / 2,
      },
    },
  };
}
