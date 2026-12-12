import {
  AnimationGroupMaskMode,
  addAnimationGroup,
  addToScene,
  clearAnimationManager,
  createAnimationGroupMask,
  createAnimationManager,
  createPbrMaterial,
  createTransformNode,
  enableAnimationBlending,
  updateAnimationManager,
  markMaterialUboDirty,
  loadGltf,
  removeFromScene,
  setMeshOpacity,
  setMeshVisible,
  setParent,
  type AnimationGroup,
  type AnimationGroupMask,
  type AnimationManager,
  type AssetContainer,
  type EngineContext,
  type Mat4,
  type Mesh,
  type SceneContext,
  type SceneNode,
  type TransformNode,
} from '@babylonjs/lite';
import type { NodeFrame, PoseLayer } from '@run-and-raid/engine-core/contract/frame.ts';
import type { ActorBox, ModelReport } from '@run-and-raid/engine-core/contract/report.ts';
import type { ModelSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import { measureBoneEdges } from '@run-and-raid/engine-core/rig/bone-edges.ts';
import { createBoneRig, glbChunks, readSkins, skinnedBody, skinOf } from './bones.ts';
import { linearRgb, surfaceRgb } from './colors.ts';
import { createPartAims } from './part-aim.ts';
import { setYawPitchRoll } from './rotation.ts';

/** One copy of a loaded model in the scene. */
export interface LiteModelInstance {
  /** Stands on its origin and faces +Z. Place and turn this. */
  readonly root: TransformNode;
  show(visible: boolean): void;
  place(
    x: number,
    y: number,
    z: number,
    yaw: number,
    pitch: number,
    roll: number,
    scale: number,
  ): void;
  /**
   * Sample pose layers. Each layer blends over the layers below it with its weight, on the bones
   * of its mask or on every bone, as Babylon's pose sampler does; a bone no layer moves rests.
   */
  pose(layers: readonly PoseLayer[]): void;
  /**
   * Multiply `tint` into the surface colours and scale the opacity. A flash moves the colours
   * toward its own, without the bright overlay a full engine lays over the shading.
   */
  look(tint: string | undefined, opacity: number, flash?: NodeFrame['flash']): void;
  /** Shift every texture of the model by `u` and `v` repeats. */
  shiftTextures(u: number, v: number): void;
  /** Turn the parts `ModelSpec.aims` names toward their targets, after the pose. */
  aim(aims: NodeFrame['aims']): void;
  /**
   * Where a joint of the model stands in the world as the last pose left it, while the copy is
   * shown: a matrix that carries points in the joint's own space. Undefined otherwise.
   */
  bone(name: string): Mat4 | undefined;
  release(): void;
}

export interface LiteModel {
  readonly report: ModelReport;
  /** A copy put back or made ahead, if one is ready now. Taking it starts making the next. */
  take(): LiteModelInstance | undefined;
  /** A new copy. Each copy owns its geometry, materials and clips. */
  instance(): Promise<LiteModelInstance>;
  /** Hide a copy and keep it for the next node that shows this model. */
  give(instance: LiteModelInstance): void;
  release(): void;
}

/**
 * The clips of one model copy, mixed on its bones by Lite's weighted mixer. A group has one time
 * and one mask, so a clip that shows in two layers or two bone regions at once is sampled by
 * copies of its group; the copies share the clip's keys.
 *
 * Owning the groups keeps the scene from ticking them itself: left to it, the first clip of every
 * file would be sampled again each frame over the pose, and each sample would put every bone it
 * does not move back to rest, so only the last region posed would show.
 */
class ClipMixer {
  readonly #manager: AnimationManager;
  readonly #groups: ReadonlyMap<string, AnimationGroup>;
  readonly #copies = new Map<string, AnimationGroup[]>();
  readonly #inUse: AnimationGroup[] = [];

  constructor(engine: EngineContext, groups: ReadonlyMap<string, AnimationGroup>) {
    this.#manager = createAnimationManager({ engine });
    enableAnimationBlending(this.#manager);
    this.#groups = groups;
    for (const group of groups.values()) this.#own(group);
  }

  #own(group: AnimationGroup) {
    group.isPlaying = false;
    group.loopAnimation = false;
    (group as { _stopped?: boolean })._stopped = true;
    addAnimationGroup(this.#manager, group);
  }

  /** The `index`th group sampling `take` this frame. */
  #group(take: string, index: number) {
    let copies = this.#copies.get(take);
    if (!copies) this.#copies.set(take, (copies = [this.#groups.get(take)!]));
    while (copies.length <= index) {
      const source = this.#groups.get(take)!;
      // A copy before the manager knew the source: the manager's own fields are not shared.
      const copy = { ...source } as AnimationGroup & Record<string, unknown>;
      for (const key of Object.keys(copy)) if (key.startsWith('_animation')) delete copy[key];
      this.#own(copy);
      copies.push(copy);
    }
    return copies[index]!;
  }

  /**
   * Sample each `(take, seconds, mask, weight)` together. Weights on a bone that add to less than
   * one leave the rest of it at rest.
   */
  sample(
    samples: readonly {
      take: string;
      seconds: number;
      mask: AnimationGroupMask | undefined;
      weight: number;
    }[],
  ) {
    for (const group of this.#inUse) (group as { _stopped?: boolean })._stopped = true;
    this.#inUse.length = 0;
    const used = new Map<string, number>();
    for (const { take, seconds, mask, weight } of samples) {
      const index = used.get(take) ?? 0;
      used.set(take, index + 1);
      const group = this.#group(take, index);
      group.currentTime = ((group as { _startTime?: number })._startTime ?? 0) + seconds;
      group.mask = mask;
      // The mixer passes a lone group at full weight to the clip's own sampler, which would put
      // the other regions' bones back to rest; a weight a hair under one keeps every group mixed.
      group.weight = Math.min(weight, 1 - 1e-6);
      (group as { _stopped?: boolean })._stopped = false;
      this.#inUse.push(group);
    }
    updateAnimationManager(this.#manager, 0);
  }

  release() {
    clearAnimationManager(this.#manager);
  }
}

function descendants(node: SceneNode, visit: (node: SceneNode) => void) {
  visit(node);
  for (const child of node.children) descendants(child, visit);
}

function meshesOf(container: AssetContainer) {
  const meshes: Mesh[] = [];
  for (const entity of container.entities)
    if ('children' in entity)
      descendants(entity, (node) => {
        if ('material' in node) meshes.push(node as Mesh);
      });
  return meshes;
}

/** Parent names of every bone and node the container holds. */
function parentNames(container: AssetContainer) {
  const parents = new Map<string, string | undefined>();
  for (const skeleton of container.skeletons ?? [])
    for (const bone of skeleton.bones) parents.set(bone.name, bone.parent?.name);
  for (const entity of container.entities) {
    if (!('children' in entity)) continue;
    descendants(entity, (node) => {
      for (const child of node.children)
        if (!parents.has(child.name)) parents.set(child.name, node.name);
      if (!parents.has(node.name)) parents.set(node.name, undefined);
    });
  }
  return parents;
}

/** The box of the model's vertices at rest after `scale`, read from the meshes' local bounds. */
function restBox(meshes: readonly Mesh[], scale: number) {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (const mesh of meshes) {
    if (!mesh.boundMin || !mesh.boundMax) continue;
    const m = mesh.worldMatrix;
    for (let corner = 0; corner < 8; corner++) {
      const x = corner & 1 ? mesh.boundMax[0] : mesh.boundMin[0];
      const y = corner & 2 ? mesh.boundMax[1] : mesh.boundMin[1];
      const z = corner & 4 ? mesh.boundMax[2] : mesh.boundMin[2];
      const world = [
        x * m[0]! + y * m[4]! + z * m[8]! + m[12]!,
        x * m[1]! + y * m[5]! + z * m[9]! + m[13]!,
        x * m[2]! + y * m[6]! + z * m[10]! + m[14]!,
      ];
      for (let axis = 0; axis < 3; axis++) {
        low[axis] = Math.min(low[axis]!, world[axis]! * scale);
        high[axis] = Math.max(high[axis]!, world[axis]! * scale);
      }
    }
  }
  if (!Number.isFinite(low[0]))
    return { lift: 0, box: { foot: 0, head: 1, halfWidth: 0.4, halfDepth: 0.4 } };
  const box: ActorBox = {
    foot: 0,
    head: high[1]! - low[1]!,
    halfWidth: (high[0]! - low[0]!) / 2,
    halfDepth: (high[2]! - low[2]!) / 2,
  };
  return { lift: -low[1]!, box };
}

type Shiftable = { uOffset?: number; vOffset?: number; texture: unknown; sampler: unknown };

/** Each material of the meshes with the textures it samples. */
function surfacesWithTextures(meshes: readonly Mesh[]) {
  const found = new Map<object, { texture: Shiftable; u: number; v: number }[]>();
  for (const mesh of meshes) {
    const material = mesh.material as unknown as Record<string, unknown> | undefined;
    if (!material || found.has(material)) continue;
    found.set(
      material,
      Object.values(material).flatMap((value) =>
        value && typeof value === 'object' && 'texture' in value && 'sampler' in value
          ? [
              {
                texture: value as Shiftable,
                u: (value as Shiftable).uOffset ?? 0,
                v: (value as Shiftable).vOffset ?? 0,
              },
            ]
          : [],
      ),
    );
  }
  return [...found]
    .filter(([, textures]) => textures.length)
    .map(([material, textures]) => ({ material, textures }));
}

/** Whether a GLB names files beside it, rather than carrying every buffer and image. */
function linksFiles(bytes: ArrayBuffer) {
  const json = glbChunks(bytes)?.json;
  if (!json) return false;
  return [...(json.images ?? []), ...(json.buffers ?? [])].some(
    ({ uri }) => uri !== undefined && !uri.startsWith('data:'),
  );
}

interface Surface {
  readonly material: Record<string, unknown>;
  readonly key: 'baseColorFactor' | 'diffuseColor';
  readonly base: readonly number[];
}

/**
 * What each layer shows of each bone region: its weight, less what the layers above it cover
 * there. A layer over the whole body is sampled once with no mask where every region sees it
 * the same; otherwise once per region it shows on.
 */
export function poseSamples(
  layers: readonly PoseLayer[],
  regions: readonly string[],
  takeOf: ReadonlyMap<string, string>,
  groups: ReadonlyMap<string, Pick<AnimationGroup, 'duration'>>,
  masks: ReadonlyMap<string, AnimationGroupMask>,
) {
  const masked = regions.length > 1;
  const shares = layers.map(() => regions.map(() => 0));
  for (const [r, region] of regions.entries()) {
    let showing = 1;
    for (let index = layers.length - 1; index >= 0 && showing > 0.001; index--) {
      const layer = layers[index]!;
      if (layer.weight <= 0 || !takeOf.has(layer.clip)) continue;
      if (layer.mask !== undefined && layer.mask !== region) continue;
      shares[index]![r] = layer.weight * showing;
      showing *= 1 - Math.min(1, layer.weight);
    }
  }
  const samples: {
    take: string;
    seconds: number;
    mask: AnimationGroupMask | undefined;
    weight: number;
  }[] = [];
  for (const [index, layer] of layers.entries()) {
    const take = takeOf.get(layer.clip);
    if (take === undefined) continue;
    const duration = groups.get(take)!.duration;
    const seconds = layer.loop
      ? Math.max(0, layer.seconds) % (duration || 1)
      : Math.max(0, Math.min(layer.seconds, duration));
    const share = shares[index]!;
    if (!masked || share.every((weight) => weight === share[0])) {
      if (share[0]! > 0) samples.push({ take, seconds, mask: undefined, weight: share[0]! });
      continue;
    }
    for (const [r, region] of regions.entries())
      if (share[r]! > 0)
        samples.push({ take, seconds, mask: masks.get(region), weight: share[r]! });
  }
  return samples;
}

export async function loadModel(
  engine: EngineContext,
  scene: SceneContext,
  spec: Pick<
    ModelSpec,
    'url' | 'scale' | 'takes' | 'aliases' | 'masks' | 'keepOrigin' | 'edges' | 'aims' | 'paints'
  >,
  signal: AbortSignal,
): Promise<LiteModel> {
  const url = new URL(spec.url, document.baseURI);
  const response = await fetch(url, { signal }).catch((error: unknown) => {
    if (signal.aborted || !(error instanceof TypeError)) throw error;
    return fetch(url, { signal });
  });
  if (!response.ok) throw new Error(`Could not load model ${spec.url}: ${response.status}`);
  const bytes = await response.arrayBuffer();
  signal.throwIfAborted();
  // Lite resolves the files a model links, such as shared textures, only against its address.
  const source = linksFiles(bytes) ? url.href : undefined;
  const skins = readSkins(bytes);

  /** Clip names a pose layer can use, mapped to the source take. */
  const takeOf = new Map<string, string>();
  const releases = new Set<() => void>();
  let report: ModelReport | undefined;
  /** How far the rig rises so the model stands on its origin. */
  let lift = 0;
  let regionOf: Map<string, string> | undefined;
  const regions = ['', ...Object.keys(spec.masks ?? {})];

  async function instance(): Promise<LiteModelInstance> {
    // Lite consumes the buffer it parses, so every copy reads its own.
    const container = await loadGltf(engine, source ?? bytes.slice(0));
    signal.throwIfAborted();
    const root = createTransformNode('model');
    const rig = createTransformNode('rig');
    setParent(rig, root);
    // `setParent` keeps the world transform, so the rig scales only after the model joins it.
    for (const entity of container.entities)
      if ('children' in entity && !entity.parent) setParent(entity, rig);
    const meshes = meshesOf(container);
    // A painted surface takes a plain material of its own, as the file's may be shared.
    for (const { mesh: name, color } of spec.paints ?? []) {
      const pattern = new RegExp(name);
      const material = createPbrMaterial({
        baseColorFactor: [...linearRgb(color), 1],
        metallicFactor: 0,
        roughnessFactor: 0.9,
      });
      for (const mesh of meshes) if (pattern.test(mesh.name)) mesh.material = material as never;
    }
    const groups = new Map<string, AnimationGroup>();
    for (const group of container.animationGroups ?? []) groups.set(group.name, group);

    if (!report) {
      const rest = restBox(meshes, spec.scale);
      lift = rest.lift;
      const { box } = rest;
      for (const name of groups.keys())
        if (!spec.takes || spec.takes.includes(name)) takeOf.set(name, name);
      for (const [name, take] of Object.entries(spec.aliases ?? {}))
        if (takeOf.has(take) && !takeOf.has(name)) takeOf.set(name, take);
      // Weapon edges are measured on the first skinned mesh, as Babylon measures them.
      const body = meshes.find((mesh) => mesh.skeleton);
      const skin = body && skinOf(body, skins);
      const bound = body && skinnedBody(body);
      const edges =
        spec.edges?.length && skin && bound
          ? measureBoneEdges(
              bound,
              (bone) => {
                const index = skin.joints.indexOf(bone);
                return index < 0 ? undefined : { index, inverseBind: skin.inverseBinds[index]! };
              },
              spec.edges,
            )
          : {};
      report = {
        clips: [...takeOf].map(([name, take]) => ({ name, seconds: groups.get(take)!.duration })),
        box,
        ...(Object.keys(edges).length && { edges }),
      };
      // A bone belongs to the first mask that names it, or to the rest of the body.
      regionOf = new Map();
      const parents = parentNames(container);
      const claim = (node: string, region: string) => {
        if (!regionOf!.has(node)) regionOf!.set(node, region);
      };
      for (const [region, mask] of Object.entries(spec.masks ?? {})) {
        const pattern = new RegExp(mask.pattern);
        const start = mask.ancestors && new RegExp(mask.ancestors.of);
        const during = mask.ancestors && new RegExp(mask.ancestors.while);
        for (const name of parents.keys()) {
          if (pattern.test(name)) claim(name, region);
          if (!start?.test(name)) continue;
          for (
            let parent = parents.get(name);
            parent && during!.test(parent);
            parent = parents.get(parent)
          )
            claim(parent, region);
        }
      }
    }
    rig.scaling.set(spec.scale, spec.scale, spec.scale);
    rig.position.y = spec.keepOrigin ? 0 : lift;

    // One mask per region, naming the bones it moves.
    const masks = new Map(
      regions.map((region) => {
        const names = [...regionOf!].filter(([, owner]) => owner === region).map(([name]) => name);
        return [
          region,
          region === ''
            ? createAnimationGroupMask(
                [...regionOf!].filter(([, owner]) => owner !== '').map(([name]) => name),
                AnimationGroupMaskMode.Exclude,
              )
            : createAnimationGroupMask(names, AnimationGroupMaskMode.Include),
        ];
      }),
    );

    const surfaces: Surface[] = [];
    const seen = new Set<object>();
    for (const mesh of meshes) {
      const material = mesh.material as unknown as Record<string, unknown>;
      if (!material || seen.has(material)) continue;
      seen.add(material);
      const key = Array.isArray(material.baseColorFactor)
        ? 'baseColorFactor'
        : Array.isArray(material.diffuseColor)
          ? 'diffuseColor'
          : undefined;
      if (key) surfaces.push({ material, key, base: [...(material[key] as number[])] });
    }

    /** The textures of each material, with the offsets they loaded with. */
    const shifts = surfacesWithTextures(meshes);
    let shiftedU = 0;
    let shiftedV = 0;

    addToScene(scene, root);
    addToScene(scene, container);
    // The scene links the file's nodes to their parents as it adds them: only now do they stand
    // where the model does, ready to carry what moves with a joint or turns toward a point.
    const nodes: SceneNode[] = [];
    for (const entity of container.entities)
      if ('children' in entity) descendants(entity, (node) => nodes.push(node));
    const makeNode = (name: string) => createTransformNode(name);
    const joints = createBoneRig(skins, meshes, nodes, makeNode, setParent);
    const turnParts = createPartAims(nodes, spec.aims, makeNode, setParent);
    const mixer = new ClipMixer(engine, groups);
    let shownTint: string | undefined;
    let shownOpacity = 1;
    let shownFlash: string | undefined;
    let shown = true;
    const release = () => {
      mixer.release();
      removeFromScene(scene, container);
      removeFromScene(scene, root);
      releases.delete(release);
    };
    releases.add(release);

    return {
      root,
      release,
      show(visible) {
        if (visible === shown) return;
        shown = visible;
        setMeshVisible(root, visible);
      },
      place(x, y, z, yaw, pitch, roll, scale) {
        root.position.set(x, y, z);
        setYawPitchRoll(root.rotationQuaternion, yaw, pitch, roll);
        root.scaling.set(scale, scale, scale);
      },
      pose(layers) {
        mixer.sample(poseSamples(layers, regions, takeOf, groups, masks));
        joints?.follow();
      },
      aim(aims) {
        turnParts?.(aims);
      },
      bone(name) {
        return shown ? joints?.world(name) : undefined;
      },
      look(tint, opacity, flash) {
        const flashKey = flash?.amount ? flash.color + flash.amount : undefined;
        if (tint === shownTint && opacity === shownOpacity && flashKey === shownFlash) return;
        for (const surface of surfaces) {
          const tintRgb = tint ? surfaceRgb(tint, surface.key) : undefined;
          const flashRgb = flashKey ? surfaceRgb(flash!.color, surface.key) : undefined;
          const color = [...surface.base];
          for (let channel = 0; channel < 3; channel++) {
            if (tintRgb) color[channel]! *= tintRgb[channel]!;
            if (flashRgb) color[channel]! += (flashRgb[channel]! - color[channel]!) * flash!.amount;
          }
          surface.material[surface.key] = color;
          markMaterialUboDirty(surface.material as never);
        }
        if (opacity !== shownOpacity) for (const mesh of meshes) setMeshOpacity(mesh, opacity);
        shownTint = tint;
        shownOpacity = opacity;
        shownFlash = flashKey;
      },
      shiftTextures(u, v) {
        if (u === shiftedU && v === shiftedV) return;
        shiftedU = u;
        shiftedV = v;
        // glTF materials read their texture transforms from the material's uniforms.
        for (const { material, textures } of shifts) {
          for (const held of textures) {
            held.texture.uOffset = held.u + u;
            held.texture.vOffset = held.v + v;
          }
          markMaterialUboDirty(material as never);
        }
      },
    };
  }

  const first = await instance();
  first.show(false);
  // Copies put back by nodes that left, and one made ahead, so a node that appears takes one
  // without parsing the model while the match runs.
  const free: LiteModelInstance[] = [first];
  let making: Promise<void> | undefined;
  let released = false;
  function makeAhead() {
    if (free.length || making || released || signal.aborted) return;
    making = instance()
      .then((made) => {
        made.show(false);
        if (released) made.release();
        else free.push(made);
      })
      .catch(() => {})
      .finally(() => {
        making = undefined;
      });
  }
  return {
    report: report!,
    take() {
      const ready = free.pop();
      makeAhead();
      return ready;
    },
    async instance() {
      return free.pop() ?? instance();
    },
    give(made) {
      made.show(false);
      if (released) made.release();
      else free.push(made);
    },
    release() {
      released = true;
      free.length = 0;
      // Each release removes itself, which a Set's iteration allows.
      for (const release of releases) release();
    },
  };
}
