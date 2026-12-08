import { monsterKinds, type MonsterKindId } from '#game/monsters/monster-kinds.ts';

/** The clip names a monster model uses for each of its moves. */
export interface MonsterClips {
  readonly walk: string;
  readonly idle: string;
  readonly bite: string;
  readonly hit: string;
  readonly death: string;
  /** Seconds into the bite clip where it reaches furthest: the bite lands there. */
  readonly biteContactSeconds: number;
}

/** GreenBlob and Mushnub (Quaternius, CC0) share their clip names. */
const blobClips: MonsterClips = {
  walk: 'Walk',
  idle: 'Idle',
  bite: 'Bite_Front',
  hit: 'HitRecieve',
  death: 'Death',
  biteContactSeconds: 7 / 30,
};

/**
 * How each monster kind looks: its model, size, clip names and where its health bar hangs. Kinds
 * may share a model; a stage model is made for each kind so each keeps its own size.
 */
export const monsterModels = {
  slime: {
    url: './assets/monsters/green-blob.glb',
    scale: 0.7,
    clips: blobClips,
    headHeight: monsterKinds.slime.bodyHeight,
  },
  bee: {
    url: './assets/monsters/armabee.glb',
    scale: 0.55,
    clips: {
      walk: 'Fast_Flying',
      idle: 'Flying_Idle',
      bite: 'Headbutt',
      hit: 'HitReact',
      death: 'Death',
      biteContactSeconds: 9 / 30,
    },
    headHeight: monsterKinds.bee.bodyHeight,
  },
  mushroom: {
    url: './assets/monsters/mushnub.glb',
    scale: 0.9,
    clips: blobClips,
    headHeight: monsterKinds.mushroom.bodyHeight,
  },
  spitter: {
    url: './assets/monsters/mushnub.glb',
    scale: 0.6,
    clips: blobClips,
    headHeight: monsterKinds.spitter.bodyHeight,
  },
  kingSlime: {
    url: './assets/monsters/green-blob.glb',
    scale: 1.9,
    clips: blobClips,
    headHeight: monsterKinds.kingSlime.bodyHeight,
  },
} as const satisfies Record<
  MonsterKindId,
  {
    url: string;
    scale: number;
    clips: MonsterClips;
    headHeight: number;
  }
>;

/** The stage model id of a monster kind. */
export const monsterModelId = (kind: MonsterKindId) => 'monster.' + kind;
