import { GaitPlayback, type MotionClips, type MotionPlayback } from './combat-motion.ts';

export interface ClipSample {
  readonly clip: string;
  readonly seconds: number;
  readonly loop: boolean;
}

/**
 * Engine-neutral pose for one frame. `body` drives every bone. `legs`, when present, replaces the
 * lower-body tracks named by `heroLegNode`. `fade` is the previous body take, frozen at its last
 * sample, to blend out with the given weight.
 */
export interface LayeredPose {
  readonly body: ClipSample;
  readonly legs?: ClipSample;
  readonly fade?: { readonly from: ClipSample; readonly weight: number; readonly legs: boolean };
}

const standing = { clip: 'idle', seconds: 0, loop: false } as const;

/**
 * Resolve a motion playback into the clip samples a renderer applies. Keeps the stride phase
 * continuous through braking and layered attacks, as Three and Babylon do with their mixers.
 */
export class LayeredPoseResolver {
  private readonly gait = new GaitPlayback<string>();
  private body?: ClipSample;
  private legsClip?: string;
  private fadeFrom?: ClipSample;
  private fadeLegs = true;
  private fadeSeconds = 0;

  private readonly clips: MotionClips;
  private readonly transition: number;

  /** `transition` is the cross-fade length when the body take changes; zero switches at once. */
  constructor(clips: MotionClips, transition = 0) {
    this.clips = clips;
    this.transition = transition;
  }

  /** A take sampled outside this resolver, such as a death clip, ends the current stride. */
  interrupt() {
    this.body = this.fadeFrom = undefined;
    this.legsClip = undefined;
  }

  resolve({ pose, gait, plantFeet }: MotionPlayback, dt = 0): LayeredPose | undefined {
    let stride: ClipSample | undefined;
    const duration = gait ? this.clips.duration(gait.clip) : 0;
    if (gait && duration) {
      const phase = this.gait.advance(
        gait.clip,
        gait.seconds,
        gait.cycleSeconds ?? duration,
        this.body?.clip,
        !!pose,
      );
      stride = { clip: gait.clip, seconds: phase * duration, loop: true };
    } else if (plantFeet) this.gait.reset();
    const take = pose ? { clip: pose.clip, seconds: pose.seconds, loop: !!pose.loop } : stride;
    if (!take || !this.clips.duration(take.clip)) return;
    const legs =
      pose && stride ? stride : plantFeet && this.clips.has('idle') ? standing : undefined;
    // The stride already moving the legs keeps going when an attack starts or ends over it.
    const keepStride =
      !!stride && (this.body?.clip === stride.clip || this.legsClip === stride.clip);
    if (this.body && this.body.clip !== take.clip) {
      this.fadeFrom = this.body;
      this.fadeSeconds = 0;
      this.fadeLegs = !keepStride;
    }
    this.body = take;
    this.legsClip = legs?.clip;
    if (!this.fadeFrom || !this.transition) return legs ? { body: take, legs } : { body: take };
    this.fadeSeconds += dt;
    const weight = Math.min(1, this.fadeSeconds / this.transition);
    const fade = weight < 1 ? { from: this.fadeFrom, weight, legs: this.fadeLegs } : undefined;
    if (!fade) this.fadeFrom = undefined;
    return { body: take, ...(legs && { legs }), ...(fade && { fade }) };
  }
}
