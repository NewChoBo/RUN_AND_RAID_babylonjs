import type { Vec3 } from '../vec3.ts';

/** An upright box around a node's origin, in metres. `foot` and `head` are heights. */
export interface ActorBox {
  readonly foot: number;
  readonly head: number;
  readonly halfWidth: number;
  readonly halfDepth: number;
}

export interface ClipReport {
  readonly name: string;
  readonly seconds: number;
}

/** The edge of a rigid part bound to a bone, in the bone's own space and units. */
export interface BoneEdge {
  /** The bound vertex nearest `EdgeRequest.innerFraction` of the way to the tip. */
  readonly inner: Vec3;
  /** The bound vertex farthest along `EdgeRequest.axis`. */
  readonly tip: Vec3;
}

export interface ModelReport {
  /** Every clip a pose layer can name, aliases included. */
  readonly clips: readonly ClipReport[];
  /**
   * The model at rest after its scale, standing on its origin: the box of its skinned vertices
   * in the bind pose, facing +Z.
   */
  readonly box: ActorBox;
  /**
   * The edges `ModelSpec.edges` asked for, by bone name. A bone the model lacks, or one with no
   * part bound to it alone, is left out; a driver that cannot measure leaves them all out.
   */
  readonly edges?: Readonly<Record<string, BoneEdge>>;
}

/** What a driver learned from the assets it loaded, by `ModelSpec.id`. */
export interface AssetReport {
  readonly models: Readonly<Record<string, ModelReport>>;
}
