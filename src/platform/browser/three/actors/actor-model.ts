import { clipTable } from '@run-and-raid/engine-core/runtime/clips.ts';
import { heroLegMask, LEGS_MASK } from '#presentation/actors/hero-rig.ts';
import type { MotionClips } from '#presentation/actors/combat-motion.ts';
import { loadModel } from '@run-and-raid/engine-driver-three/models.ts';

/** A raid actor: one model with the hero clip names and leg mask. */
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
      masks: { [LEGS_MASK]: heroLegMask },
    },
    signal,
  );
  const actor = model.instance();
  const { box, clips } = model.report;
  const motion = clipTable(clips) satisfies MotionClips;
  return {
    root: actor.root,
    height: box.head,
    halfWidth: box.halfWidth,
    halfDepth: box.halfDepth,
    motion,
    /** Apply the actor's pose layers. */
    pose: actor.pose,
  };
}
