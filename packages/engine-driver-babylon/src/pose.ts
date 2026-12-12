import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Animation } from '@babylonjs/core/Animations/animation.js';
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup.js';
import type { PoseLayer } from '@run-and-raid/engine-core/contract/frame.ts';
import type { ClipReport } from '@run-and-raid/engine-core/contract/report.ts';
import type { ModelSpec } from '@run-and-raid/engine-core/contract/stage.ts';

/** One animated property of one node. */
interface Channel {
  readonly value: Quaternion | Vector3;
  /** The value the model was loaded with. A channel no layer moves returns to it. */
  readonly bind: Quaternion | Vector3;
  /** The bone mask the node belongs to, or the empty string for the rest of the body. */
  readonly region: string;
  /** The `pose` call that last wrote the value. */
  posed: number;
}

interface Take {
  readonly from: number;
  readonly to: number;
  readonly seconds: number;
  readonly tracks: readonly { readonly channel: Channel; readonly animation: Animation }[];
  readonly channels: ReadonlySet<Channel>;
}

export interface PoseSampler {
  /** The clips a layer can name: the model's takes and their aliases. */
  readonly clips: readonly ClipReport[];
  /**
   * Sample pose layers onto the model's nodes. Each layer blends over the pose so far with its
   * weight, on the bones of its mask or on every bone. The result depends on the layers alone:
   * a bone no layer moves is in the pose the model was loaded with.
   */
  pose(layers: readonly PoseLayer[]): void;
}

function copy(to: Quaternion | Vector3, from: Quaternion | Vector3) {
  if (to instanceof Quaternion) to.copyFrom(from as Quaternion);
  else to.copyFrom(from as Vector3);
}

/** The bone mask each node belongs to: the first that names it. */
function nodeRegions(nodes: Iterable<TransformNode>, masks: ModelSpec['masks']) {
  const regions = new Map<TransformNode, string>();
  const all = [...nodes];
  for (const [region, mask] of Object.entries(masks ?? {})) {
    const pattern = new RegExp(mask.pattern);
    const start = mask.ancestors && new RegExp(mask.ancestors.of);
    const during = mask.ancestors && new RegExp(mask.ancestors.while);
    for (const node of all) {
      if (pattern.test(node.name) && !regions.has(node)) regions.set(node, region);
      if (!start?.test(node.name)) continue;
      for (
        let parent = node.parent;
        parent instanceof TransformNode && during!.test(parent.name);
        parent = parent.parent
      )
        if (!regions.has(parent)) regions.set(parent, region);
    }
  }
  return regions;
}

/**
 * Sample a model's imported takes as pose layers. It reads the takes' keys itself, so the
 * animation groups never play and no time passes inside the engine.
 */
export function createPoseSampler(
  groups: readonly AnimationGroup[],
  spec: Pick<ModelSpec, 'takes' | 'aliases' | 'masks'>,
): PoseSampler {
  const animated = new Set<TransformNode>();
  for (const group of groups)
    for (const { target } of group.targetedAnimations)
      if (target instanceof TransformNode) animated.add(target);
  const regions = nodeRegions(animated, spec.masks);
  const channels = new Map<string, Channel>();
  function channel(node: TransformNode, property: string) {
    const key = node.uniqueId + ':' + property;
    let made = channels.get(key);
    if (made) return made;
    const value =
      property === 'rotationQuaternion'
        ? (node.rotationQuaternion ??= Quaternion.FromEulerVector(node.rotation))
        : property === 'position'
          ? node.position
          : node.scaling;
    made = { value, bind: value.clone(), region: regions.get(node) ?? '', posed: 0 };
    channels.set(key, made);
    return made;
  }

  const takes = new Map<string, Take>();
  for (const group of groups) {
    if (spec.takes && !spec.takes.includes(group.name)) continue;
    const rate = group.targetedAnimations[0]?.animation.framePerSecond;
    if (!rate || group.to <= group.from || takes.has(group.name)) continue;
    const tracks: { channel: Channel; animation: Animation }[] = [];
    for (const { target, animation } of group.targetedAnimations) {
      const property = animation.targetProperty;
      // Morph weights and the like are not part of a pose.
      if (!(target instanceof TransformNode)) continue;
      if (property !== 'rotationQuaternion' && property !== 'position' && property !== 'scaling')
        continue;
      tracks.push({ channel: channel(target, property), animation });
    }
    takes.set(group.name, {
      from: group.from,
      to: group.to,
      seconds: (group.to - group.from) / rate,
      tracks,
      channels: new Set(tracks.map((track) => track.channel)),
    });
  }
  for (const [name, source] of Object.entries(spec.aliases ?? {})) {
    const take = takes.get(source);
    if (take && !takes.has(name)) takes.set(name, take);
  }

  let call = 0;
  return {
    clips: [...takes].map(([name, { seconds }]) => ({ name, seconds })),
    pose(layers) {
      call++;
      const sampled = layers.map((layer) => (layer.weight > 0 ? takes.get(layer.clip) : undefined));
      for (let index = 0; index < layers.length; index++) {
        const layer = layers[index]!;
        const take = sampled[index];
        if (!take) continue;
        const time = layer.loop
          ? Math.max(0, layer.seconds) % take.seconds
          : Math.max(0, Math.min(layer.seconds, take.seconds));
        const frame = take.from + (take.to - take.from) * (time / take.seconds);
        for (const { channel: target, animation } of take.tracks) {
          if (layer.mask !== undefined && layer.mask !== target.region) continue;
          // A later layer that replaces this bone outright makes this sample unseen.
          let replaced = false;
          for (let later = index + 1; later < layers.length && !replaced; later++) {
            const above = layers[later]!;
            replaced =
              above.weight >= 1 &&
              (above.mask === undefined || above.mask === target.region) &&
              !!sampled[later]?.channels.has(target);
          }
          if (replaced) continue;
          const { value, bind } = target;
          // The pose so far is the bind pose until a layer writes the bone.
          if (target.posed !== call && layer.weight < 1) copy(value, bind);
          target.posed = call;
          const sample: Quaternion | Vector3 = animation.evaluate(frame);
          if (layer.weight >= 1) copy(value, sample);
          else if (value instanceof Quaternion)
            Quaternion.SlerpToRef(value, sample as Quaternion, layer.weight, value);
          else Vector3.LerpToRef(value, sample as Vector3, layer.weight, value);
        }
      }
      for (const target of channels.values()) {
        if (target.posed === call || target.posed === 0) continue;
        copy(target.value, target.bind);
        target.posed = 0;
      }
    },
  };
}
