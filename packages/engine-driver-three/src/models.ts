import {
  AnimationClip,
  AnimationMixer,
  Box3,
  Color,
  Group,
  Matrix4,
  Mesh,
  Object3D,
  PropertyBinding,
  Texture,
  type AnimationAction,
  type Material,
  type Interpolant,
  type KeyframeTrack,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { PoseLayer } from '@run-and-raid/engine-core/contract/frame.ts';
import type { ModelReport } from '@run-and-raid/engine-core/contract/report.ts';
import type { ModelSpec } from '@run-and-raid/engine-core/contract/stage.ts';

/** One copy of a loaded model in the scene. */
export interface ThreeModelInstance {
  /** Stands on its origin and faces +Z in game space. Place and turn this. */
  readonly root: Group;
  /** Sample pose layers in order, each over the pose so far. */
  pose(layers: readonly PoseLayer[]): void;
  /** Multiply `tint` into the surface colours and scale the opacity. */
  look(tint: string | undefined, opacity: number): void;
}

export interface ThreeModel {
  readonly report: ModelReport;
  /** The first call returns the loaded model, later calls copies that share its geometry. */
  instance(): ThreeModelInstance;
}

/** GLTFLoader writes spaces in node names as underscores. */
const boneName = (node: string) => node.replaceAll('_', ' ');

function meshMaterials(root: Object3D) {
  const materials = new Set<Material>();
  root.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    for (const material of Array.isArray(child.material) ? child.material : [child.material])
      materials.add(material);
  });
  return materials;
}

export async function loadModel(
  spec: Pick<ModelSpec, 'url' | 'scale' | 'takes' | 'aliases' | 'masks' | 'carried'>,
  signal: AbortSignal,
): Promise<ThreeModel> {
  const url = new URL(spec.url, document.baseURI);
  const response = await fetch(url, { signal }).catch((error: unknown) => {
    if (signal.aborted || !(error instanceof TypeError)) throw error;
    return fetch(url, { signal });
  });
  if (!response.ok) throw new Error(`Could not load model ${spec.url}: ${response.status}`);
  const model = await new GLTFLoader().parseAsync(
    await response.arrayBuffer(),
    new URL('.', url).href,
  );

  const stand = (scene: Object3D) => {
    const root = new Group();
    const rig = new Group();
    root.add(rig);
    rig.add(scene);
    rig.scale.setScalar(spec.scale);
    return { root, rig };
  };
  const first = stand(model.scene);
  const bounds = new Box3().setFromObject(first.rig);
  const lift = -bounds.min.y;
  first.rig.position.y = lift;

  const clips = new Map(
    model.animations
      .filter((clip) => !spec.takes || spec.takes.includes(clip.name))
      .map((clip) => [clip.name, clip]),
  );
  for (const [name, take] of Object.entries(spec.aliases ?? {})) {
    const clip = clips.get(take);
    if (clip && !clips.has(name)) clips.set(name, clip);
  }

  // A bone belongs to the first mask that names it, or to the rest of the body.
  const regionOfNode = new Map<string, string>();
  const claim = (node: string, region: string) => {
    if (!regionOfNode.has(node)) regionOfNode.set(node, region);
  };
  for (const [region, mask] of Object.entries(spec.masks ?? {})) {
    const pattern = new RegExp(mask.pattern);
    const start = mask.ancestors && new RegExp(mask.ancestors.of);
    const during = mask.ancestors && new RegExp(mask.ancestors.while);
    model.scene.traverse((node) => {
      const name = boneName(node.name);
      if (pattern.test(name)) claim(node.name, region);
      if (!start?.test(name)) return;
      for (
        let parent = node.parent;
        parent && during!.test(boneName(parent.name));
        parent = parent.parent
      )
        claim(parent.name, region);
    });
  }
  const regions = ['', ...Object.keys(spec.masks ?? {})];
  const parts = new Map<string, AnimationClip | null>();
  /** The tracks of one clip that move one region's bones. */
  function part(name: string, region: string) {
    const key = region + '\n' + name;
    let clip = parts.get(key);
    if (clip !== undefined) return clip;
    const whole = clips.get(name);
    const tracks = whole?.duration
      ? whole.tracks.filter(
          (track) =>
            (regionOfNode.get(PropertyBinding.parseTrackName(track.name).nodeName) ?? '') ===
            region,
        )
      : [];
    clip = tracks.length ? new AnimationClip(key, whole!.duration, tracks) : null;
    parts.set(key, clip);
    return clip;
  }

  function boneTracks(node: Object3D) {
    return new Map(
      [...new Set(clips.values())].map((clip) => {
        const tracks: { property: 'position' | 'quaternion' | 'scale'; sample: Interpolant }[] = [];
        for (const track of clip.tracks) {
          const { nodeName, propertyName } = PropertyBinding.parseTrackName(track.name);
          if (nodeName !== node.name) continue;
          if (
            propertyName !== 'position' &&
            propertyName !== 'quaternion' &&
            propertyName !== 'scale'
          )
            continue;
          // GLTFLoader selects the interpolant, including its cubic spline implementation.
          const typed = track as KeyframeTrack & { createInterpolant(): Interpolant };
          tracks.push({ property: propertyName, sample: typed.createInterpolant() });
        }
        return [clip, tracks] as const;
      }),
    );
  }
  function bone(node: Object3D) {
    return {
      name: node.name,
      bind: node.clone(false),
      tracks: boneTracks(node),
      region: regionOfNode.get(node.name) ?? '',
    };
  }
  const carried: { target: ReturnType<typeof bone>; chain: ReturnType<typeof bone>[] }[] = [];
  for (const rule of spec.carried ?? []) {
    const pattern = new RegExp(rule.pattern);
    const by = new RegExp(rule.by);
    const anchor = rule.anchor && new RegExp(rule.anchor);
    model.scene.traverse((node) => {
      if (!pattern.test(boneName(node.name))) return;
      const sibling = node.parent?.children.find(
        (other) => other !== node && by.test(boneName(other.name)),
      );
      if (!sibling) return;
      let end: Object3D | undefined = sibling;
      if (anchor) {
        end = undefined;
        sibling.traverse((child) => {
          if (child !== sibling && !end && anchor.test(boneName(child.name))) end = child;
        });
      }
      if (!end) return;
      const chain = [];
      for (let link: Object3D | null = end; link; link = link.parent) {
        chain.unshift(bone(link));
        if (link === sibling) break;
      }
      carried.push({ target: bone(node), chain });
    });
  }

  const releases: (() => void)[] = [];
  function dispose() {
    for (const release of releases) release();
    const textures = new Set<Texture>();
    model.scene.traverse((child) => {
      if (child instanceof Mesh) child.geometry.dispose();
    });
    for (const material of meshMaterials(model.scene)) {
      for (const value of Object.values(material))
        if (value instanceof Texture) textures.add(value);
      material.dispose();
    }
    const images = new Set<ImageBitmap>();
    for (const texture of textures) {
      if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap)
        images.add(texture.image);
      texture.dispose();
    }
    for (const image of images) image.close();
  }
  if (signal.aborted) {
    dispose();
    signal.throwIfAborted();
  }
  signal.addEventListener('abort', dispose, { once: true });

  function animate(scene: Object3D, root: Group): ThreeModelInstance {
    const pairs = carried.map((pair) => ({
      target: pair.target,
      node: scene.getObjectByName(pair.target.name)!,
      chain: pair.chain.map((link) => ({ ...link, node: scene.getObjectByName(link.name)! })),
      saved: new Object3D(),
      corrected: false,
    }));
    const reference = new Object3D();
    const matrix = new Matrix4();
    const final = new Matrix4();
    const mixer = new AnimationMixer(scene);
    const playing = new Map<AnimationClip, AnimationAction>();
    const wanted = new Map<AnimationClip, { weight: number; seconds: number; loop: boolean }>();
    const surfaces = [...meshMaterials(scene)].map((material) => ({
      material,
      color:
        'color' in material && material.color instanceof Color
          ? { live: material.color, base: material.color.clone() }
          : undefined,
      opacity: material.opacity,
      transparent: material.transparent,
    }));
    const tintColor = new Color();
    let shownTint: string | undefined;
    let shownOpacity = 1;
    releases.push(() => {
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
    });
    return {
      root,
      pose(layers) {
        // PropertyMixer can skip unchanged tracks. Give it back its own previous pose.
        for (const pair of pairs) {
          if (!pair.corrected) continue;
          pair.node.position.copy(pair.saved.position);
          pair.node.quaternion.copy(pair.saved.quaternion);
          pair.node.scale.copy(pair.saved.scale);
          pair.corrected = false;
        }
        wanted.clear();
        for (const region of regions) {
          // What the layers above leave of each layer underneath.
          let showing = 1;
          for (let index = layers.length - 1; index >= 0 && showing > 0.001; index--) {
            const layer = layers[index]!;
            if (layer.mask !== undefined && layer.mask !== region) continue;
            const clip = part(layer.clip, region);
            if (!clip) continue;
            const weight = layer.weight * showing;
            showing *= 1 - layer.weight;
            if (weight <= 0) continue;
            const earlier = wanted.get(clip);
            if (earlier) earlier.weight += weight;
            else wanted.set(clip, { weight, seconds: layer.seconds, loop: layer.loop });
          }
        }
        for (const [clip, action] of playing) {
          if (wanted.has(clip)) continue;
          action.stop();
          playing.delete(clip);
        }
        for (const [clip, { weight, seconds, loop }] of wanted) {
          let action = playing.get(clip);
          if (!action) {
            action = mixer.clipAction(clip);
            action.reset().play();
            action.paused = true;
            playing.set(clip, action);
          }
          action.setEffectiveWeight(weight);
          action.time = loop
            ? Math.max(0, seconds) % clip.duration
            : Math.max(0, Math.min(seconds, clip.duration));
        }
        mixer.update(0);
        for (const pair of pairs) {
          const { node, target, chain } = pair;
          function lastLayer(bone: typeof target) {
            for (let index = layers.length - 1; index >= 0; index--) {
              const layer = layers[index]!;
              if (layer.weight <= 0 || (layer.mask !== undefined && layer.mask !== bone.region))
                continue;
              const clip = clips.get(layer.clip);
              if (
                clip &&
                bone.tracks.get(clip)?.length &&
                wanted.has(part(layer.clip, bone.region)!)
              )
                return layer;
            }
          }
          const owner = lastLayer(target);
          if (!owner || chain.every((link) => lastLayer(link) === owner)) continue;
          const clip = clips.get(owner.clip)!;
          const action = playing.get(part(owner.clip, target.region)!)!;
          matrix.identity();
          final.identity();
          for (const link of chain) {
            reference.position.copy(link.bind.position);
            reference.quaternion.copy(link.bind.quaternion);
            reference.scale.copy(link.bind.scale);
            for (const { property, sample } of link.tracks.get(clip)!)
              reference[property].fromArray(sample.evaluate(action.time));
            reference.updateMatrix();
            link.node.updateMatrix();
            matrix.multiply(reference.matrix);
            final.multiply(link.node.matrix);
          }
          node.updateMatrix();
          pair.saved.position.copy(node.position);
          pair.saved.quaternion.copy(node.quaternion);
          pair.saved.scale.copy(node.scale);
          pair.corrected = true;
          matrix.invert().premultiply(final).multiply(node.matrix);
          matrix.decompose(node.position, node.quaternion, node.scale);
        }
      },
      look(tint, opacity) {
        if (tint === shownTint && opacity === shownOpacity) return;
        shownTint = tint;
        shownOpacity = opacity;
        if (tint) tintColor.set(tint);
        for (const surface of surfaces) {
          if (surface.color) {
            surface.color.live.copy(surface.color.base);
            if (tint) surface.color.live.multiply(tintColor);
          }
          surface.material.opacity = surface.opacity * opacity;
          surface.material.transparent = surface.transparent || opacity < 1;
        }
      },
    };
  }

  let original: ThreeModelInstance | undefined;
  return {
    report: {
      clips: [...clips].map(([name, clip]) => ({ name, seconds: clip.duration })),
      box: {
        foot: 0,
        head: bounds.max.y - bounds.min.y,
        halfWidth: (bounds.max.x - bounds.min.x) / 2,
        halfDepth: (bounds.max.z - bounds.min.z) / 2,
      },
    },
    instance() {
      if (!original) return (original = animate(model.scene, first.root));
      const scene = cloneSkinned(model.scene);
      const copies = new Map<Material, Material>();
      const copy = (material: Material) => {
        let made = copies.get(material);
        if (!made) copies.set(material, (made = material.clone()));
        return made;
      };
      scene.traverse((child) => {
        if (!(child instanceof Mesh)) return;
        child.material = Array.isArray(child.material)
          ? child.material.map(copy)
          : copy(child.material);
      });
      releases.push(() => {
        for (const material of copies.values()) material.dispose();
      });
      const { root, rig } = stand(scene);
      rig.position.y = lift;
      return animate(scene, root);
    },
  };
}
