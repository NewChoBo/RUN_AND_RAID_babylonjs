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

export interface ModelReport {
  /** Every clip a pose layer can name, aliases included. */
  readonly clips: readonly ClipReport[];
  /**
   * The model at rest after its scale, standing on its origin: the box of its skinned vertices
   * in the bind pose, facing +Z.
   */
  readonly box: ActorBox;
}

/** What a driver learned from the assets it loaded, by `ModelSpec.id`. */
export interface AssetReport {
  readonly models: Readonly<Record<string, ModelReport>>;
}
