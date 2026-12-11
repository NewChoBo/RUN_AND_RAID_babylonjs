import {
  Color3,
  LoadAssetContainerAsync,
  PBRMaterial,
  StandardMaterial,
  Texture,
  TransformNode,
  type AbstractMesh,
  type AssetContainer,
  type Scene,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
// Baked scenery links WebP textures and keeps painted surfaces unlit.
import '@babylonjs/loaders/glTF/2.0/Extensions/EXT_texture_webp.js';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_unlit.js';
import type { NodeFrame, PoseLayer } from '@run-and-raid/engine-core/contract/frame.ts';
import type { ModelReport } from '@run-and-raid/engine-core/contract/report.ts';
import type { ModelSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import type { WatchBattleLook } from './battle-lighting.ts';
import { bodyOpacity } from './body-opacity.ts';
import { createPoseSampler } from './pose.ts';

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
  /** Subscribes to the look features the stage draws with. */
  readonly watchLook: WatchBattleLook;
  /** Sample pose layers in order, each over the pose so far. */
  pose(layers: readonly PoseLayer[]): void;
  /** Multiply `tint` into the surface colours and scale the opacity. */
  look(tint: string | undefined, opacity: number): void;
  /** Paint the surfaces toward `flash.color` by `flash.amount`. */
  flash(flash: NodeFrame['flash']): void;
  /** Shift every texture of the model by `u` and `v` repeats. */
  shiftTextures(u: number, v: number): void;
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
  /** Remove the model from the scene and release what it loaded. */
  dispose(): void;
}

/** Texture offsets for a model's meshes, added to the ones they loaded with. */
function textureShift(meshes: () => readonly AbstractMesh[]) {
  let textures: { texture: Texture; u: number; v: number }[] | undefined;
  let shownU = 0;
  let shownV = 0;
  return (u: number, v: number) => {
    if (u === shownU && v === shownV) return;
    shownU = u;
    shownV = v;
    textures ??= [
      ...new Set(meshes().flatMap((mesh) => mesh.material?.getActiveTextures() ?? [])),
    ].flatMap((texture) =>
      texture instanceof Texture ? [{ texture, u: texture.uOffset, v: texture.vOffset }] : [],
    );
    for (const held of textures) {
      held.texture.uOffset = held.u + u;
      held.texture.vOffset = held.v + v;
    }
  };
}

/** Tint and opacity for a model's meshes, as they are when it first asks for either. */
function modelLook(meshes: () => readonly AbstractMesh[]) {
  let surfaces: { live: Color3; base: Color3 }[] | undefined;
  let setOpacity: ReturnType<typeof bodyOpacity> | undefined;
  let shownTint: string | undefined;
  let shownOpacity = 1;
  return (tint: string | undefined, opacity: number) => {
    if (tint !== shownTint) {
      shownTint = tint;
      if (!surfaces) {
        surfaces = [];
        for (const material of new Set(meshes().map((mesh) => mesh.material))) {
          const live =
            material instanceof PBRMaterial
              ? material.albedoColor
              : material instanceof StandardMaterial
                ? material.diffuseColor
                : undefined;
          if (live) surfaces.push({ live, base: live.clone() });
        }
      }
      const colour = tint === undefined ? undefined : Color3.FromHexString(tint).toLinearSpace();
      for (const { live, base } of surfaces) {
        live.copyFrom(base);
        if (colour) live.multiplyInPlace(colour);
      }
    }
    if (opacity !== shownOpacity) {
      shownOpacity = opacity;
      (setOpacity ??= bodyOpacity(meshes()))(opacity);
    }
  };
}

/** An overlay over a model's meshes, as a struck body flashes. */
function modelFlash(meshes: () => readonly AbstractMesh[]) {
  let shownColor: string | undefined;
  let shownAmount = 0;
  return (flash: NodeFrame['flash']) => {
    const amount = flash?.amount ?? 0;
    const color = amount > 0 ? flash!.color : shownColor;
    if (amount === shownAmount && color === shownColor) return;
    const overlay = color === undefined ? undefined : Color3.FromHexString(color);
    for (const mesh of meshes()) {
      mesh.renderOverlay = amount > 0;
      mesh.overlayAlpha = amount;
      if (overlay) mesh.overlayColor.copyFrom(overlay);
    }
    shownAmount = amount;
    shownColor = color;
  };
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
  // What the model subscribed to ends with it.
  const stops: (() => void)[] = [];
  const watch: WatchBattleLook = (apply) => {
    const stop = watchLook(apply);
    stops.push(stop);
    return stop;
  };
  // The takes blend from the pose the model was loaded in, before a finish dresses it.
  const sampler = createPoseSampler(container.animationGroups, spec);
  const node = new TransformNode(spec.id + ' node', scene);
  const body = container.meshes[0]!;
  body.scaling.scaleInPlace(spec.scale);
  const model: BabylonModel = {
    spec,
    scene,
    node,
    body,
    container,
    parent: node,
    watchLook: watch,
    pose: sampler.pose,
    look: modelLook(() => node.getChildMeshes()),
    flash: modelFlash(() => node.getChildMeshes()),
    shiftTextures: textureShift(() => node.getChildMeshes()),
  };
  finish?.prepare?.(model);
  const { min, max } = body.getHierarchyBoundingVectors(true);
  if (!spec.keepOrigin) body.position.y -= min.y;
  body.parent = model.parent;
  model.parent.computeWorldMatrix(true);
  const scale = model.parent.absoluteScaling;
  const size = max.subtract(min);
  finish?.complete?.(model);
  for (const mesh of node.getChildMeshes()) {
    mesh.isPickable = false;
    if (spec.fog === false) mesh.applyFog = false;
  }
  return {
    ...model,
    dispose() {
      for (const stop of stops) stop();
      container.dispose();
      node.dispose();
    },
    report: {
      clips: [...sampler.clips],
      box: {
        foot: spec.keepOrigin ? min.y * scale.y : 0,
        head: size.y * scale.y,
        halfWidth: (size.x * scale.x) / 2,
        halfDepth: (size.z * scale.z) / 2,
      },
    },
  };
}
