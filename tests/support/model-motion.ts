import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup.js';
import { clipTable } from '@run-and-raid/engine-core/runtime/clips.ts';
import { createPoseSampler } from '@run-and-raid/engine-driver-babylon/pose.ts';
import { characterAnimationId } from '#content/characters/catalogs/character-assets.ts';
import { createActorPoses, type ActorPoses } from '#presentation/actors/actor-poses.ts';
import { heroLegMask, LEGS_MASK } from '#presentation/actors/hero-rig.ts';

/**
 * A model's takes on the gameplay clock, for tests that pose a loaded model the way a stage does.
 * The shared pose layers decide what plays, how takes fade and how a stride carries on; the
 * Babylon driver's sampler applies them to the model's nodes.
 */
export class ModelMotion {
  private readonly clips: ReturnType<typeof clipTable>;
  private readonly poses: ActorPoses;
  private readonly apply: ReturnType<typeof createPoseSampler>['pose'];

  constructor(groups: readonly AnimationGroup[], names: readonly string[], locomotion = 'run') {
    // Clip names by the model take that plays them.
    const sources = new Map<string, string>();
    for (const name of new Set(names.map(characterAnimationId))) {
      const group =
        groups.find((candidate) => candidate.name === name) ??
        groups.find((candidate) => characterAnimationId(candidate.name) === name);
      if (!group?.targetedAnimations.length || group.to <= group.from)
        throw Error('Missing model animation: ' + name);
      sources.set(name, group.name);
    }
    // A model without a run take strides on the loop it names.
    const loop = locomotion !== 'run' && sources.get(locomotion);
    if (loop) sources.set('run', loop);
    const sampler = createPoseSampler(groups, {
      takes: [...new Set(sources.values())],
      aliases: Object.fromEntries([...sources].filter(([name, take]) => name !== take)),
      masks: { [LEGS_MASK]: heroLegMask },
    });
    this.clips = clipTable(sampler.clips);
    this.poses = createActorPoses(this.clips);
    this.apply = sampler.pose;
  }

  has(name: string) {
    return this.clips.has(name);
  }
  duration(name: string) {
    return this.clips.duration(name);
  }
  private show(layers: ReturnType<ActorPoses['play']>) {
    // A take the model does not have leaves the pose it shows.
    if (layers) this.apply(layers);
  }
  idle(seconds: number) {
    this.show(this.poses.idle(seconds));
  }
  once(name: string, elapsedSeconds: number, dt: number) {
    this.show(this.poses.once(name, elapsedSeconds, dt));
  }
  loop(name: string, seconds: number, dt: number) {
    this.show(this.poses.loop(name, seconds, dt));
  }
  gait(name: string, seconds: number, dt: number, cycleSeconds?: number) {
    const clip = this.clips.has(name) ? name : 'run';
    this.show(this.poses.play({ gait: { clip, seconds, cycleSeconds } }, dt));
  }
  seek(name: string, fraction: number, dt: number, blend = true) {
    this.show(this.poses.seek(name, fraction, dt, blend));
  }
  play(playback: Parameters<ActorPoses['play']>[0], dt: number) {
    this.show(this.poses.play(playback, dt));
  }
  standby(seconds: number, blendSeconds?: number) {
    this.show(this.poses.standby(seconds, blendSeconds));
  }
  death(seconds: number, dt: number, settled: boolean) {
    this.show(this.poses.death(seconds, dt, settled));
  }
}
