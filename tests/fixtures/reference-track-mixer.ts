import {
  Quaternion,
  TransformNode,
  Vector3,
  type Animation,
  type AnimationGroup,
} from '@babylonjs/core';
import { characterAnimationId } from '#content/characters/catalogs/character-assets.ts';
import { heroLegNode } from '#presentation/actors/hero-rig.ts';
import { GaitPlayback, type MotionPlayback } from '#presentation/actors/combat-motion.ts';

type Track = { key: string } & (
  | {
      rotation: true;
      animation: Animation;
      value: Quaternion;
      previous: Quaternion;
      bind: Quaternion;
    }
  | { rotation: false; animation: Animation; value: Vector3; previous: Vector3; bind: Vector3 }
);

interface Clip {
  group: AnimationGroup;
  seconds: number;
  tracks: Track[];
  lowerBody: Track[];
  channels: Map<string, Track>;
}

function frameAt(clip: Clip, fraction: number) {
  return clip.group.from + (clip.group.to - clip.group.from) * fraction;
}

/**
 * The mixer the Babylon adapter posed its models with before pose layers. It blends a new take
 * from the bone values on screen. The pose layer tests compare the shared layers with it.
 *
 * One thing differs from the adapter's last version: the lower body skips a fade only when the
 * stride was layered under a take in the frame before. The adapter kept that flag from any
 * earlier layered stride, so the legs of a stride that began after a full-body take could snap.
 */
export class ReferenceTrackMixer {
  private readonly clips = new Map<string, Clip>();
  private playing?: Clip;
  private blendTime = 0;
  private blendLowerBody = true;
  private readonly gaitPlayback = new GaitPlayback<Clip>();
  private strideLayered = false;

  constructor(groups: readonly AnimationGroup[], names: readonly string[], locomotion = 'run') {
    for (const name of new Set(names.map(characterAnimationId))) {
      const group =
        groups.find((candidate) => candidate.name === name) ??
        groups.find((candidate) => characterAnimationId(candidate.name) === name);
      if (!group?.targetedAnimations.length || group.to <= group.from)
        throw Error('Missing model animation: ' + name);
      const tracks = group.targetedAnimations.map(({ target, animation }): Track => {
        if (!(target instanceof TransformNode)) throw Error('Expected animated node: ' + name);
        const key = target.name + ':' + animation.targetProperty;
        if (animation.targetProperty === 'position' || animation.targetProperty === 'scaling')
          return {
            key,
            rotation: false,
            animation,
            value: target[animation.targetProperty],
            previous: Vector3.Zero(),
            bind: target[animation.targetProperty].clone(),
          };
        if (animation.targetProperty !== 'rotationQuaternion')
          throw Error('Unexpected model animation channel: ' + animation.targetProperty);
        const value = (target.rotationQuaternion ??= Quaternion.FromEulerVector(target.rotation));
        return {
          key,
          rotation: true,
          animation,
          value,
          previous: Quaternion.Identity(),
          bind: value.clone(),
        };
      });
      const fps = tracks[0]!.animation.framePerSecond;
      const hips = new Set<TransformNode>();
      for (const { target } of group.targetedAnimations) {
        if (!/^Bip001 [LR] Thigh$/.test(target.name)) continue;
        for (
          let parent = target.parent;
          parent instanceof TransformNode && /^Bip001(?:[ .]|$)/.test(parent.name);
          parent = parent.parent
        )
          hips.add(parent);
      }
      const lowerBody = tracks.filter((_, index) => {
        const target = group.targetedAnimations[index]!.target;
        return heroLegNode.test(target.name) || hips.has(target);
      });
      this.clips.set(name, {
        group,
        tracks,
        lowerBody,
        seconds: (group.to - group.from) / fps,
        channels: new Map(tracks.map((track) => [track.key, track])),
      });
    }
    const loop = this.clips.get(locomotion);
    if (locomotion !== 'run' && loop) this.clips.set('run', loop);
  }

  has(name: string) {
    return this.clips.has(name);
  }
  duration(name: string) {
    return this.clips.get(name)?.seconds ?? 0;
  }
  idle(seconds: number) {
    const clip = this.clips.get('idle');
    if (clip) this.sample(clip, (seconds % clip.seconds) / clip.seconds, 0, false);
    else this.seek('run', 0, 0, false);
  }
  once(name: string, elapsedSeconds: number, dt: number) {
    const clip = this.clips.get(name);
    if (clip) this.sample(clip, Math.min(1, Math.max(0, elapsedSeconds / clip.seconds)), dt);
  }
  loop(name: string, seconds: number, dt: number) {
    const clip = this.clips.get(name) ?? this.clips.get('run');
    if (!clip) return;
    this.sample(clip, (seconds % clip.seconds) / clip.seconds, dt);
  }

  plantFeet() {
    this.gaitPlayback.reset();
    const idle = this.clips.get('idle');
    for (const track of this.playing?.lowerBody ?? []) {
      const standing = idle?.channels.get(track.key);
      if (standing && idle) track.value.copyFrom(standing.animation.evaluate(idle.group.from));
      else if (track.rotation) track.value.copyFrom(track.bind);
      else track.value.copyFrom(track.bind);
    }
  }

  gait(name: string, seconds: number, dt: number, cycleSeconds?: number, legsOnly = false) {
    const clip = this.clips.get(name) ?? this.clips.get('run');
    if (!clip) return;
    const cycle = cycleSeconds ?? clip.seconds;
    const wasLayered = this.strideLayered;
    const phase = this.gaitPlayback.advance(clip, seconds, cycle, this.playing, legsOnly);
    if (!legsOnly) {
      this.sample(clip, phase, dt, true, wasLayered);
      return;
    }
    // Keep the authored attack on the torso and weapon while the legs keep their stride.
    const frame = frameAt(clip, phase);
    for (const track of clip.lowerBody) track.value.copyFrom(track.animation.evaluate(frame));
  }

  seek(name: string, fraction: number, dt: number, blend = true) {
    const clip = this.clips.get(name);
    if (clip) this.sample(clip, Math.min(1, Math.max(0, fraction)), dt, blend);
  }

  play({ pose, gait, plantFeet }: MotionPlayback, dt: number) {
    if (pose?.loop) this.loop(pose.clip, pose.seconds, dt);
    else if (pose) this.once(pose.clip, pose.seconds, dt);
    if (gait) this.gait(gait.clip, gait.seconds, dt, gait.cycleSeconds, !!pose);
    else if (plantFeet) this.plantFeet();
    this.strideLayered = !!gait && !!pose;
  }

  private sample(clip: Clip, fraction: number, dt: number, blend = true, keepStride = false) {
    const transition = 0.1;
    const changing = this.playing !== clip;
    if (changing) {
      this.blendTime = this.playing ? 0 : transition;
      this.blendLowerBody = !keepStride;
      this.playing = clip;
    }
    this.blendTime = blend ? Math.min(transition, this.blendTime + dt) : transition;
    const weight = this.blendTime / transition;
    const frame = frameAt(clip, fraction);
    for (const track of clip.tracks) {
      const trackWeight = !this.blendLowerBody && clip.lowerBody.includes(track) ? 1 : weight;
      if (track.rotation) {
        if (changing && weight < 1) track.previous.copyFrom(track.value);
        const pose: Quaternion = track.animation.evaluate(frame);
        track.value.copyFrom(pose);
        if (trackWeight < 1)
          Quaternion.SlerpToRef(track.previous, track.value, trackWeight, track.value);
      } else {
        if (changing && weight < 1) track.previous.copyFrom(track.value);
        const pose: Vector3 = track.animation.evaluate(frame);
        track.value.copyFrom(pose);
        if (trackWeight < 1)
          Vector3.LerpToRef(track.previous, track.value, trackWeight, track.value);
      }
    }
  }
}
