import {
  Quaternion,
  TransformNode,
  Vector3,
  type Animation,
  type AnimationGroup,
} from '@babylonjs/core';
import { characterAnimationId } from '#content/characters/catalogs/character-assets.ts';
import type { AirMovement } from '#game/pawn/movement/air-movement.ts';

type Track =
  | { rotation: true; animation: Animation; value: Quaternion; previous: Quaternion }
  | { rotation: false; animation: Animation; value: Vector3; previous: Vector3 };

interface Clip {
  group: AnimationGroup;
  seconds: number;
  tracks: Track[];
  legs: Track[];
}

/** Sample imported glTF tracks on the gameplay clock, including while seeking an attack. */
export class ModelMotion {
  private readonly clips = new Map<string, Clip>();
  private playing?: Clip;
  private blendTime = 0;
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
        if (animation.targetProperty === 'position' || animation.targetProperty === 'scaling')
          return {
            rotation: false,
            animation,
            value: target[animation.targetProperty],
            previous: Vector3.Zero(),
          };
        if (animation.targetProperty !== 'rotationQuaternion')
          throw Error('Unexpected model animation channel: ' + animation.targetProperty);
        const value = (target.rotationQuaternion ??= Quaternion.FromEulerVector(target.rotation));
        return { rotation: true, animation, value, previous: Quaternion.Identity() };
      });
      const fps = tracks[0]!.animation.framePerSecond;
      const legs = tracks.filter((_, index) =>
        /^Bip001 [LR] (Thigh|Calf|Foot|Toe0(Nub)?)$/.test(
          group.targetedAnimations[index]!.target.name,
        ),
      );
      this.clips.set(name, { group, tracks, legs, seconds: (group.to - group.from) / fps });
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
    this.gaitTime = seconds;
    this.lastGait = clip;
    this.gaitLayered = legsOnly;
    if (!legsOnly) {
      this.sample(clip, this.gaitPhase, dt);
      return;
    }
    // Keep the authored attack on the torso and weapon while the legs keep their stride.
    const frame = clip.group.from + (clip.group.to - clip.group.from) * this.gaitPhase;
    for (const track of clip.legs) track.value.copyFrom(track.animation.evaluate(frame));
  }

  seek(name: string, fraction: number, dt: number, blend = true) {
    const clip = this.clips.get(name);
    if (clip) this.sample(clip, Math.min(1, Math.max(0, fraction)), dt, blend);
  }

  private sample(clip: Clip, fraction: number, dt: number, blend = true) {
    const transition = 0.1;
    const changing = this.playing !== clip;
    if (changing) {
      this.blendTime = this.playing ? 0 : transition;
      this.playing = clip;
    }
    this.blendTime = blend ? Math.min(transition, this.blendTime + dt) : transition;
    const weight = this.blendTime / transition;
    const frame = clip.group.from + (clip.group.to - clip.group.from) * fraction;
    for (const track of clip.tracks) {
      if (track.rotation) {
        if (changing && weight < 1) track.previous.copyFrom(track.value);
        const pose: Quaternion = track.animation.evaluate(frame);
        if (weight === 1) track.value.copyFrom(pose);
        else Quaternion.SlerpToRef(track.previous, pose, weight, track.value);
      } else {
        if (changing && weight < 1) track.previous.copyFrom(track.value);
        const pose: Vector3 = track.animation.evaluate(frame);
        if (weight === 1) track.value.copyFrom(pose);
        else Vector3.LerpToRef(track.previous, pose, weight, track.value);
      }
    }
  }
}

/** The airborne jump starts its own clip on the tick of the accepted jump. */
export function airJumpTime(
  motion: Pick<ModelMotion, 'has'> | undefined,
  air: Readonly<AirMovement> | null,
  tickRate: number,
  subtick: number,
) {
  if (air?.second && motion?.has('airJump')) return (air.elapsed + subtick) / tickRate;
}
