import { AnimationMixer, Box3, Group, Mesh, Texture, type AnimationAction } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { characterAnimationId } from '#content/characters/catalogs/character-assets.ts';
import type { MotionClips } from '../../../../presentation/actors/combat-motion.ts';

export async function loadActorModel(path: string, scale: number, signal: AbortSignal) {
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
  let playing: AnimationAction | undefined;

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
  return {
    root,
    height: bounds.max.y - bounds.min.y,
    motion,
    sample(name: string, seconds: number, loop = false) {
      const clip = clips.get(name);
      if (!clip || !clip.duration) return;
      const action = mixer.clipAction(clip);
      if (playing !== action) {
        playing?.stop();
        action.reset().play();
        action.paused = true;
        playing = action;
      }
      action.time = loop
        ? Math.max(0, seconds) % clip.duration
        : Math.max(0, Math.min(seconds, clip.duration));
      mixer.update(0);
    },
  };
}
