import {
  AnimationClip,
  AnimationMixer,
  Box3,
  Group,
  Mesh,
  PropertyBinding,
  Texture,
  type AnimationAction,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { characterAnimationId } from '#content/characters/catalogs/character-assets.ts';
import { heroLegNode } from '#presentation/actors/hero-rig.ts';
import type { MotionClips, MotionPlayback } from '#presentation/actors/combat-motion.ts';
import { LayeredPoseResolver, type ClipSample } from '#presentation/actors/layered-pose.ts';

export async function loadActorModel(
  path: string,
  scale: number,
  signal: AbortSignal,
  locomotion = 'run',
) {
  const url = new URL(path, document.baseURI);
  const response = await fetch(url, { signal }).catch((error: unknown) => {
    if (signal.aborted || !(error instanceof TypeError)) throw error;
    return fetch(url, { signal });
  });
  if (!response.ok) throw new Error(`Could not load model ${path}: ${response.status}`);
  const model = await new GLTFLoader().parseAsync(
    await response.arrayBuffer(),
    new URL('.', url).href,
  );
  const root = new Group();
  const rig = new Group();
  root.add(rig);
  rig.add(model.scene);
  rig.scale.setScalar(scale);
  const bounds = new Box3().setFromObject(rig);
  rig.position.y -= bounds.min.y;
  const mixer = new AnimationMixer(model.scene);
  const clips = new Map(model.animations.map((clip) => [characterAnimationId(clip.name), clip]));
  const run = clips.get(characterAnimationId(locomotion));
  if (!clips.has('run') && run) clips.set('run', run);
  const legs = new Set<string>();
  model.scene.traverse((node) => {
    const name = node.name.replaceAll('_', ' ');
    if (heroLegNode.test(name)) legs.add(node.name);
    if (!/^Bip001 [LR] Thigh$/.test(name)) return;
    for (
      let parent = node.parent;
      parent && /^Bip001(?:[ _.]|$)/.test(parent.name);
      parent = parent.parent
    ) {
      legs.add(parent.name);
    }
  });
  const isLowerTrack = (name: string) => legs.has(PropertyBinding.parseTrackName(name).nodeName);
  const layers = new Map(
    [...clips].map(([name, clip]) => [
      name,
      {
        upper: new AnimationClip(
          name,
          clip.duration,
          clip.tracks.filter((track) => !isLowerTrack(track.name)),
        ),
        lower: new AnimationClip(
          name,
          clip.duration,
          clip.tracks.filter((track) => isLowerTrack(track.name)),
        ),
      },
    ]),
  );
  let playing: AnimationAction | undefined;
  let stepping: AnimationAction | undefined;

  function seek(action: AnimationAction, seconds: number, loop: boolean) {
    const duration = action.getClip().duration;
    action.time = loop ? Math.max(0, seconds) % duration : Math.max(0, Math.min(seconds, duration));
  }

  function dispose() {
    mixer.stopAllAction();
    mixer.uncacheRoot(model.scene);
    const textures = new Set<Texture>();
    model.scene.traverse((child) => {
      if (!(child instanceof Mesh)) return;
      child.geometry.dispose();
      for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
        for (const value of Object.values(material))
          if (value instanceof Texture) textures.add(value);
        material.dispose();
      }
    });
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

  const motion = {
    has: (name) => clips.has(name),
    duration: (name) => clips.get(name)?.duration ?? 0,
  } satisfies MotionClips;
  const poses = new LayeredPoseResolver(motion);
  function sample(name: string, seconds: number, loop = false, legs?: ClipSample) {
    const clip = clips.get(name);
    if (!clip || !clip.duration) return;
    const lowerClip = legs ? layers.get(legs.clip)?.lower : undefined;
    const stride = lowerClip?.tracks.length ? mixer.clipAction(lowerClip) : undefined;
    if (stepping !== stride) {
      stepping?.stop();
      stepping = stride;
      if (stride) {
        stride.reset().play();
        stride.paused = true;
      }
    }
    const action = mixer.clipAction(stride ? layers.get(name)!.upper : clip);
    if (playing !== action) {
      playing?.stop();
      action.reset().play();
      action.paused = true;
      playing = action;
    }
    seek(action, seconds, loop);
    if (stride && legs) seek(stride, legs.seconds, legs.loop);
    mixer.update(0);
  }
  return {
    root,
    height: bounds.max.y - bounds.min.y,
    halfWidth: (bounds.max.x - bounds.min.x) / 2,
    halfDepth: (bounds.max.z - bounds.min.z) / 2,
    motion,
    sample(name: string, seconds: number, loop = false) {
      poses.interrupt();
      sample(name, seconds, loop);
    },
    play(playback: MotionPlayback) {
      const pose = poses.resolve(playback);
      if (pose) sample(pose.body.clip, pose.body.seconds, pose.body.loop, pose.legs);
    },
  };
}
