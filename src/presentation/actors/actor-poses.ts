import type { PoseLayer } from '@run-and-raid/engine-core/contract/frame.ts';
import type { MotionClips, MotionPlayback } from './combat-motion.ts';
import { LayeredPoseResolver } from './layered-pose.ts';

/** Cross-fade length when an actor's body take changes. */
export const ACTOR_POSE_TRANSITION = 0.1;

/**
 * The pose layers of one actor, from the takes its motion asks for. Every renderer applies the
 * same layers, so a take fades and a stride carries on the same way in each. A call returns
 * nothing when the model has no such take: the actor keeps the pose it shows.
 */
export function createActorPoses(clips: MotionClips, transition = ACTOR_POSE_TRANSITION) {
  const resolver = new LayeredPoseResolver(clips, transition);
  type Layers = readonly PoseLayer[] | undefined;
  const layers = (playback: MotionPlayback, dt: number, cut = false): Layers =>
    resolver.resolve(playback, dt, cut)?.layers;
  /** Stand in the idle loop, or in the first run pose of a model without one. */
  const idle = (seconds: number) =>
    clips.has('idle')
      ? layers({ pose: { clip: 'idle', seconds, loop: true } }, 0, true)
      : layers({ pose: { clip: 'run', seconds: 0 } }, 0, true);
  /** Play a take from its start and hold its last pose. */
  const once = (clip: string, seconds: number, dt: number) =>
    layers({ pose: { clip, seconds } }, dt);
  /** Loop a take, or the run when the model has no such take. */
  const loop = (clip: string, seconds: number, dt: number) =>
    layers({ pose: { clip: clips.has(clip) ? clip : 'run', seconds, loop: true } }, dt);
  /** Show a take at a fraction of its length. Without `blend` it shows at once. */
  const seek = (clip: string, fraction: number, dt: number, blend = true) =>
    layers(
      { pose: { clip, seconds: Math.min(1, Math.max(0, fraction)) * clips.duration(clip) } },
      dt,
      !blend,
    );
  return {
    idle,
    once,
    loop,
    seek,
    /** A resolved motion: a body take, a stride, or a take over a stride. */
    play: (playback: MotionPlayback, dt: number) => layers(playback, dt),
    /** Wait in the idle loop. With `blendSeconds` the loop fades in over the pose on screen. */
    standby: (seconds: number, blendSeconds?: number) =>
      blendSeconds !== undefined && clips.has('idle')
        ? loop('idle', seconds, blendSeconds)
        : idle(seconds),
    /** Fall, then hold the last pose of the take once the actor has `settled`. */
    death: (seconds: number, dt: number, settled: boolean) =>
      settled ? seek('death', 1, 0, false) : once('death', seconds, dt),
  };
}

export type ActorPoses = ReturnType<typeof createActorPoses>;
