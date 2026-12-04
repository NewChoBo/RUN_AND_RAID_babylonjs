import { clipTable } from '@run-and-raid/engine-core/runtime/clips.ts';
import { heroLegMask } from '#presentation/actors/hero-rig.ts';
import type { MotionClips } from '#presentation/actors/combat-motion.ts';
import type { ClipSample, LayeredPose } from '#presentation/actors/layered-pose.ts';
import { loadModel } from '@run-and-raid/engine-driver-three/models.ts';

/** A raid actor: one model with the hero clip names and leg mask, sampled without cross-fades. */
export async function loadActorModel(
  path: string,
  scale: number,
  signal: AbortSignal,
  locomotion = 'run',
) {
  const model = await loadModel(
    {
      url: path,
      scale,
      // Earlier models exported the death take as `fall`.
      aliases: { death: 'fall', ...(locomotion !== 'run' && { run: locomotion }) },
      masks: { legs: heroLegMask },
    },
    signal,
  );
  const actor = model.instance();
  const { box, clips } = model.report;
  const motion = clipTable(clips) satisfies MotionClips;
  function sample(body: ClipSample, legs?: ClipSample) {
    // A missing take keeps the pose the model already shows.
    if (!motion.duration(body.clip)) return;
    actor.pose(
      legs
        ? [
            { ...body, weight: 1 },
            { ...legs, weight: 1, mask: 'legs' },
          ]
        : [{ ...body, weight: 1 }],
    );
  }
  return {
    root: actor.root,
    height: box.head,
    halfWidth: box.halfWidth,
    halfDepth: box.halfDepth,
    motion,
    /** Sample one clip over the whole body. */
    sample: (clip: string, seconds: number, loop = false) => sample({ clip, seconds, loop }),
    /** Apply resolved layers: the body take, with the stride on the leg bones when present. */
    apply: ({ body, legs }: LayeredPose) => sample(body, legs),
  };
}
