import {
  Quaternion,
  TransformNode,
  Vector3,
  type Animation,
  type AnimationGroup,
} from '@babylonjs/core';
import { characterAnimationId } from '#content/characters/catalogs/character-assets.ts';
import type { MotionFrame } from '../../../../presentation/actors/combat-motion.ts';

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

const lowerBodyNode = /^(Bip001(?: Pelvis)?|Bip001 [LR] (Thigh|Calf|Foot|Toe0(Nub)?))$/;

/** Sample imported glTF tracks on the gameplay clock, including while seeking an attack. */
export class ModelMotion {
  private readonly clips = new Map<string, Clip>();
  private playing?: Clip;
  private blendTime = 0;
  private blendLowerBody = true;
  private lastGait?: Clip;
  private gaitTime = 0;
  private gaitPhase = 0;
  private gaitLayered = false;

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
        return lowerBodyNode.test(target.name) || hips.has(target);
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
    this.lastGait = undefined;
    this.gaitLayered = false;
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
    // Keep the supporting foot in phase when braking changes the cycle or the take.
    this.gaitPhase =
      this.lastGait &&
      (this.playing === this.lastGait || this.gaitLayered || legsOnly) &&
      seconds >= this.gaitTime
        ? (this.gaitPhase + (seconds - this.gaitTime) / cycle) % 1
        : (seconds % cycle) / cycle;
    const wasLayered = this.gaitLayered;
    this.gaitTime = seconds;
    this.lastGait = clip;
    this.gaitLayered = legsOnly;
    if (!legsOnly) {
      this.sample(clip, this.gaitPhase, dt, true, wasLayered);
      return;
    }
    // Keep the authored attack on the torso and weapon while the legs keep their stride.
    const frame = frameAt(clip, this.gaitPhase);
    for (const track of clip.lowerBody) track.value.copyFrom(track.animation.evaluate(frame));
  }

  seek(name: string, fraction: number, dt: number, blend = true) {
    const clip = this.clips.get(name);
    if (clip) this.sample(clip, Math.min(1, Math.max(0, fraction)), dt, blend);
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

/** The airborne jump starts its own clip on the tick of the accepted jump. */
export function sampleCombatPose(
  motion: ModelMotion,
  frame: MotionFrame,
  dt: number,
  gait?: { clip: string; seconds: number; cycleSeconds?: number },
) {
  const { pose } = frame;
  if (pose?.loop) motion.loop(pose.clip, pose.seconds, dt);
  else if (pose) motion.once(pose.clip, pose.seconds, dt);
  if (gait && (!pose || frame.stride)) {
    motion.gait(gait.clip, gait.seconds, dt, gait.cycleSeconds, !!pose);
  } else if (pose && frame.stride) motion.plantFeet();
  return !!(pose || gait);
}
