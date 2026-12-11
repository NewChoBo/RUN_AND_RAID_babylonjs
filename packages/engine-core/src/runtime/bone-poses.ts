import type { Wire } from '../contract/wire.ts';
import type { Vec3 } from '../vec3.ts';

/** A bone of the model a node shows. */
export type BoneRef = Wire<'BoneRef'>;

/** Frames a bone stays asked for after the last question about it. */
const watchFrames = 120;

const keyOf = (node: number, bone: string) => node + '\u0001' + bone;

/**
 * `EngineStage.bonePoints` for a driver whose engine draws in another process. A bone the frame
 * builder asks about is asked for with the frames that follow (`Frame.bones`), for as long as the
 * questions keep coming; the engine sends its pose back once it has drawn each of them (`Poses`),
 * and points in the bone's space are placed from the latest pose it sent.
 */
export function createBonePoses() {
  const watched = new Map<string, { readonly ref: BoneRef; asked: number }>();
  let poses = new Map<string, Wire<'BonePose'>>();
  let frame = 0;
  return {
    /** The bones the next frame asks for. Call once for each frame sent. */
    next(): BoneRef[] {
      frame++;
      const bones: BoneRef[] = [];
      for (const [key, held] of watched) {
        if (frame - held.asked > watchFrames) watched.delete(key);
        else bones.push(held.ref);
      }
      return bones;
    },
    /** The poses the engine sent back for a frame. A bone it left out has no answer. */
    receive(wire: Wire<'Poses'>) {
      poses = new Map(wire.bones.map((pose) => [keyOf(pose.node, pose.bone), pose]));
    },
    bonePoints(node: number, bone: string, points: readonly Vec3[]): Vec3[] | undefined {
      const key = keyOf(node, bone);
      const held = watched.get(key);
      if (held) held.asked = frame;
      else watched.set(key, { ref: { node, bone }, asked: frame });
      const pose = poses.get(key);
      if (!pose) return undefined;
      const { origin, x: u, y: v, z: w } = pose;
      return points.map(({ x, y, z }) => ({
        x: origin.x + u.x * x + v.x * y + w.x * z,
        y: origin.y + u.y * x + v.y * y + w.y * z,
        z: origin.z + u.z * x + v.z * y + w.z * z,
      }));
    },
  };
}
