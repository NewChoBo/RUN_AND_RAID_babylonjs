import type { PoseLayer } from '@run-and-raid/engine-core/contract/frame.ts';
import { GaitPlayback, type MotionClips, type MotionPlayback } from './combat-motion.ts';
import { LEGS_MASK } from './hero-rig.ts';

export interface ClipSample {
  readonly clip: string;
  readonly seconds: number;
  readonly loop: boolean;
}

/**
 * Engine-neutral pose for one frame. `layers` is what a stage driver applies. The other fields
 * name the parts for a host that builds its own layers: `body` drives every bone, `legs`
 * replaces the lower body, and `fade` is the previous body take, frozen at its last sample, to
 * blend out with the given weight.
 */
export interface LayeredPose {
  readonly layers: readonly PoseLayer[];
  readonly body: ClipSample;
  readonly legs?: ClipSample;
  readonly fade?: { readonly from: ClipSample; readonly weight: number; readonly legs: boolean };
}

const standing = { clip: 'idle', seconds: 0, loop: false } as const;

/** The most frozen layers a fade keeps when takes change faster than they fade. */
const deepestFade = 6;

/**
 * Resolve a motion playback into the pose layers a driver applies. It keeps the stride phase
 * continuous through braking and layered attacks, and cross-fades a new body take from the pose
 * that was on screen when it began, so a take that starts during a fade does not jump.
 */
export class LayeredPoseResolver {
  private readonly gait = new GaitPlayback<string>();
  private body?: ClipSample;
  private legsClip?: string;
  /** The layers of the last resolved pose. */
  private shown: readonly PoseLayer[] = [];
  /** The pose on screen when the current fade began. Empty when nothing is fading. */
  private frozen: readonly PoseLayer[] = [];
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

  /** Forget the pose on screen: the next take starts at once, on a fresh stride. */
  interrupt() {
    this.body = this.fadeFrom = undefined;
    this.legsClip = undefined;
    this.shown = this.frozen = [];
  }

  /**
   * `dt` is the time since the last resolved pose. With `cut` the take shows at once, ending
   * any fade.
   */
  resolve({ pose, gait, plantFeet }: MotionPlayback, dt = 0, cut = false): LayeredPose | undefined {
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
    if (cut || !this.transition) {
      this.frozen = [];
      this.fadeFrom = undefined;
    } else if (this.body && this.body.clip !== take.clip) {
      this.frozen = this.shown;
      this.fadeFrom = this.body;
      this.fadeSeconds = 0;
      this.fadeLegs = !keepStride;
    }
    this.body = take;
    this.legsClip = legs?.clip;
    let weight = 1;
    if (this.frozen.length) {
      this.fadeSeconds += dt;
      weight = Math.min(1, this.fadeSeconds / this.transition);
      if (weight >= 1) {
        this.frozen = [];
        this.fadeFrom = undefined;
      }
    }
    const fading = this.frozen.length > 0;
    // The legs follow the stride, or skip the fade when the stride carried on under the take.
    const lower: PoseLayer | undefined = legs
      ? { ...legs, weight: 1, mask: LEGS_MASK }
      : fading && !this.fadeLegs
        ? { ...take, weight: 1, mask: LEGS_MASK }
        : undefined;
    const layers: PoseLayer[] = [];
    if (fading) {
      // What the leg layer on top replaces is never seen.
      const under = this.frozen.filter((layer) => !lower || layer.mask !== LEGS_MASK);
      // Takes that change faster than they fade drop the oldest layers, down to a whole-body one.
      let oldest = Math.max(0, under.length - deepestFade);
      while (oldest > 0 && under[oldest]!.mask !== undefined) oldest--;
      layers.push({ ...under[oldest]!, weight: 1 }, ...under.slice(oldest + 1));
    }
    layers.push({ ...take, weight });
    if (lower) layers.push(lower);
    this.shown = layers;
    return {
      layers,
      body: take,
      ...(legs && { legs }),
      ...(fading && { fade: { from: this.fadeFrom!, weight, legs: this.fadeLegs } }),
    };
  }
}
