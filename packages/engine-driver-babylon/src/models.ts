import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import { AssetContainer } from '@babylonjs/core/assetContainer.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { MultiMaterial } from '@babylonjs/core/Materials/multiMaterial.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import type { Scene } from '@babylonjs/core/scene.js';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
// Baked scenery links WebP textures and keeps painted surfaces unlit.
import '@babylonjs/loaders/glTF/2.0/Extensions/EXT_texture_webp.js';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_unlit.js';
import type { NodeFrame, PoseLayer } from '@run-and-raid/engine-core/contract/frame.ts';
import type { BoneEdge, ModelReport } from '@run-and-raid/engine-core/contract/report.ts';
import type { EdgeRequest, ModelSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import type { WatchBattleLook } from './battle-lighting.ts';
import { bodyOpacity } from './body-opacity.ts';
import { createPoseSampler } from './pose.ts';
import { createPartAims } from './part-aim.ts';
import { dressModel } from './model-parts.ts';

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
  /** Turn the parts `ModelSpec.aims` names toward their targets, after the pose. */
  aim(aims: NodeFrame['aims']): void;
}

/**
 * A step registered for a `ModelSpec.finish.key`. `prepare` runs before the driver stands the
 * model on its node and measures it; `complete` runs after, for what does not count toward the
 * model's box.
 */
export interface BabylonFinish {
  prepare?(model: BabylonModel): void;
  complete?(model: BabylonModel): void;
}

export interface LoadedBabylonModel extends BabylonModel {
  readonly report: ModelReport;
}

/** The copies of a model a stage shows (`ModelSpec.instances`), loaded from one file. */
export interface LoadedBabylonModels {
  readonly copies: readonly LoadedBabylonModel[];
  /** Remove every copy from the scene and release what the file loaded. */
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
  let surfaces: { live: Color3; base: Color3; linear: boolean }[] | undefined;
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
          // PBR albedo is linear; Standard diffuse, as the classic finish makes it, is gamma.
          if (live)
            surfaces.push({ live, base: live.clone(), linear: material instanceof PBRMaterial });
        }
      }
      const gamma = tint === undefined ? undefined : Color3.FromHexString(tint);
      const linear = gamma?.toLinearSpace();
      for (const surface of surfaces) {
        surface.live.copyFrom(surface.base);
        const colour = surface.linear ? linear : gamma;
        if (colour) surface.live.multiplyInPlace(colour);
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

const plain = ({ x, y, z }: Vector3) => ({ x, y, z });

/**
 * The edges of the rigid parts `requests` ask for, in the space of each part's bone. A part is
 * the vertices of the skinned body bound to its bone alone, so a wider hammer head or a shorter
 * blade follows the equipped skin.
 */
export function measureEdges(
  meshes: readonly AbstractMesh[],
  requests: readonly EdgeRequest[],
): Record<string, BoneEdge> {
  const edges: Record<string, BoneEdge> = {};
  const body = meshes.find((mesh) => mesh.skeleton);
  const positions = body?.getVerticesData(VertexBuffer.PositionKind);
  const joints = body?.getVerticesData(VertexBuffer.MatricesIndicesKind);
  const weights = body?.getVerticesData(VertexBuffer.MatricesWeightsKind);
  if (!body?.skeleton || !positions || !joints || !weights) return edges;
  for (const { bone: name, axis, innerFraction } of requests) {
    const bone = body.skeleton.bones.find((candidate) => candidate.name === name);
    if (!bone?.getTransformNode()) continue;
    const vertices: Vector3[] = [];
    let tip: Vector3 | undefined;
    const inverseBind = bone.getAbsoluteInverseBindMatrix();
    const joint = bone.getIndex();
    for (let i = 0; i < positions.length / 3; i++) {
      if (joints[i * 4] !== joint || weights[i * 4]! < 0.99) continue;
      const point = Vector3.FromArray(positions, i * 3);
      Vector3.TransformCoordinatesToRef(point, inverseBind, point);
      vertices.push(point);
      if (!tip || point[axis] > tip[axis]) tip = point;
    }
    if (!tip || tip[axis] <= 0) continue;
    const target = tip.scale(innerFraction);
    const inner = vertices.reduce((best, point) =>
      Vector3.DistanceSquared(target, point) < Vector3.DistanceSquared(target, best) ? point : best,
    );
    edges[name] = { inner: plain(inner), tip: plain(tip) };
  }
  return edges;
}

/** `nodes` in the order their sources stand in `sources`, matched by name. */
function inOrder<T extends { name: string }>(nodes: readonly T[], sources: readonly T[]) {
  const order = new Map<string, number>();
  for (const [index, { name }] of sources.entries()) if (!order.has(name)) order.set(name, index);
  const last = sources.length;
  return [...nodes].sort((a, b) => (order.get(a.name) ?? last) - (order.get(b.name) ?? last));
}

/**
 * Another copy of a loaded file, as it loaded: its own nodes, skeletons, animation groups and
 * materials over the file's geometry and images. Searches by name find the nodes they find in the
 * file.
 */
function copyOf(source: AssetContainer) {
  const entries = source.instantiateModelsToScene((name) => name, true, {
    doNotInstantiate: true,
  });
  const copy = new AssetContainer(source.scene);
  const nodes = entries.rootNodes.flatMap((root) => [root, ...root.getDescendants(false)]);
  copy.meshes.push(
    ...inOrder(
      nodes.filter((node): node is AbstractMesh => node instanceof AbstractMesh),
      source.meshes,
    ),
  );
  copy.transformNodes.push(
    ...inOrder(
      nodes.filter(
        (node): node is TransformNode =>
          node instanceof TransformNode && !(node instanceof AbstractMesh),
      ),
      source.transformNodes,
    ),
  );
  copy.skeletons.push(...entries.skeletons);
  copy.animationGroups.push(...entries.animationGroups);
  for (const { material } of copy.meshes) {
    if (!material) continue;
    const parts = material instanceof MultiMaterial ? material.subMaterials : [material];
    if (material instanceof MultiMaterial && !copy.multiMaterials.includes(material))
      copy.multiMaterials.push(material);
    for (const part of parts) {
      if (!part || copy.materials.includes(part)) continue;
      copy.materials.push(part);
      for (const texture of part.getActiveTextures())
        if (!copy.textures.includes(texture)) copy.textures.push(texture);
    }
  }
  return copy;
}

/**
 * Stand a loaded copy of a model on a node. `report` is the first copy's, which every copy
 * shares; without one the copy measures itself. The box is the model's meshes in their bind pose
 * after every scale above them, so a rig a finish adds counts.
 */
function standModel(
  scene: Scene,
  spec: ModelSpec,
  container: AssetContainer,
  finish: BabylonFinish | undefined,
  watchLook: WatchBattleLook,
  report: ModelReport | undefined,
) {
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
    aim: () => {},
  };
  finish?.prepare?.(model);
  const { min, max } = body.getHierarchyBoundingVectors(true);
  if (!spec.keepOrigin) body.position.y -= min.y;
  body.parent = model.parent;
  model.parent.computeWorldMatrix(true);
  const scale = model.parent.absoluteScaling;
  const size = max.subtract(min);
  finish?.complete?.(model);
  dressModel(model);
  if (!report) {
    const edges = spec.edges?.length ? measureEdges(container.meshes, spec.edges) : {};
    report = {
      clips: [...sampler.clips],
      box: {
        foot: spec.keepOrigin ? min.y * scale.y : 0,
        head: size.y * scale.y,
        halfWidth: (size.x * scale.x) / 2,
        halfDepth: (size.z * scale.z) / 2,
      },
      ...(Object.keys(edges).length && { edges }),
    };
  }
  // Parts bind to turn in the pose the model loaded in, standing unturned on its node.
  model.aim = createPartAims(container, spec.aims) ?? model.aim;
  for (const mesh of node.getChildMeshes()) {
    mesh.isPickable = false;
    if (spec.fog === false) mesh.applyFog = false;
  }
  const loaded: LoadedBabylonModel = { ...model, report };
  return {
    loaded,
    dispose() {
      for (const stop of stops) stop();
      container.dispose();
      node.dispose();
    },
  };
}

/**
 * Load a model's file once and stand `count` copies of it, each on its own node and measured
 * alike. The copies come from the file as it loaded, before the first is dressed.
 */
export async function loadModels(
  scene: Scene,
  spec: ModelSpec,
  finish: BabylonFinish | undefined,
  watchLook: WatchBattleLook,
  aborted: () => boolean,
  count = 1,
): Promise<LoadedBabylonModels | undefined> {
  const source = await LoadAssetContainerAsync(spec.url, scene, {
    pluginOptions: { gltf: { animationStartMode: 0 } },
  });
  if (aborted() || scene.isDisposed) {
    source.dispose();
    return;
  }
  source.addAllToScene();
  const containers = [source];
  const stood: ReturnType<typeof standModel>[] = [];
  // The file's own copy goes last: the others draw with its geometry.
  const dispose = () => {
    for (const container of containers.slice(stood.length).reverse()) container.dispose();
    for (const { dispose } of [...stood].reverse()) dispose();
  };
  try {
    for (let copy = 1; copy < count; copy++) containers.push(copyOf(source));
    for (const container of containers)
      stood.push(standModel(scene, spec, container, finish, watchLook, stood[0]?.loaded.report));
  } catch (error) {
    dispose();
    throw error;
  }
  return { copies: stood.map(({ loaded }) => loaded), dispose };
}
