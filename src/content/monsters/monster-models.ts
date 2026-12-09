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

const beeClips: MonsterClips = {
  walk: 'Fast_Flying',
  idle: 'Flying_Idle',
  bite: 'Headbutt',
  hit: 'HitReact',
  death: 'Death',
  biteContactSeconds: 9 / 30,
};

/** How one monster kind looks. Lengths are metres. */
export interface MonsterLook {
  readonly url: string;
  /** Source units to metres: kinds that share a model differ by this and by `tint`. */
  readonly scale: number;
  readonly clips: MonsterClips;
  /** Where its health bar hangs: above the top of the model at this scale. */
  readonly headHeight: number;
  /** sRGB hex multiplied into the model's colours. The model's own colours when absent. */
  readonly tint?: string;
}

const blob = './assets/monsters/green-blob.glb';
const bee = './assets/monsters/armabee.glb';
const mushnub = './assets/monsters/mushnub.glb';
/** How tall each model stands at scale 1, in metres: the mushroom's cap rises above its body. */
const modelHeight = { blob: 1.84, bee: 3.08, mushnub: 3.24 };
/** A bar's height over a model of `height` at `scale`, clear of its top. */
const above = (height: number, scale: number) => Math.round((height * scale + 0.15) * 100) / 100;

/**
 * How each monster kind looks: its model, size, tint, clip names and where its health bar hangs.
 * Kinds share the three models; a stage model is made for each kind so each keeps its own size.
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
    clips: beeClips,
    headHeight: monsterKinds.bee.bodyHeight,
  },
  mushroom: {
    url: './assets/monsters/mushnub.glb',
    scale: 0.9,
    clips: blobClips,
    headHeight: above(modelHeight.mushnub, 0.9),
  },
  spitter: {
    url: './assets/monsters/mushnub.glb',
    scale: 0.6,
    clips: blobClips,
    headHeight: above(modelHeight.mushnub, 0.6),
  },
  charger: {
    url: bee,
    scale: 0.8,
    clips: beeClips,
    headHeight: above(modelHeight.bee, 0.8),
    tint: '#ff7a5c',
  },
  exploder: {
    url: blob,
    scale: 0.6,
    clips: blobClips,
    headHeight: above(modelHeight.blob, 0.6),
    tint: '#ff9a3d',
  },
  splitter: {
    url: blob,
    scale: 1.05,
    clips: blobClips,
    headHeight: above(modelHeight.blob, 1.05),
    tint: '#7fb4ff',
  },
  splitling: {
    url: blob,
    scale: 0.42,
    clips: blobClips,
    headHeight: above(modelHeight.blob, 0.42),
    tint: '#7fb4ff',
  },
  brute: {
    url: mushnub,
    scale: 1.2,
    clips: blobClips,
    headHeight: above(modelHeight.mushnub, 1.2),
    tint: '#c79bff',
  },
  mortar: {
    url: mushnub,
    scale: 0.75,
    clips: blobClips,
    headHeight: above(modelHeight.mushnub, 0.75),
    tint: '#ffd95e',
  },
  healer: {
    url: bee,
    scale: 0.5,
    clips: beeClips,
    headHeight: above(modelHeight.bee, 0.5),
    tint: '#8dffb0',
  },
  kingSlime: {
    url: blob,
    scale: 1.9,
    clips: blobClips,
    headHeight: monsterKinds.kingSlime.bodyHeight,
  },
} as const satisfies Record<MonsterKindId, MonsterLook>;

/** How the kind `id` looks. */
export const monsterLook = (id: MonsterKindId): MonsterLook => monsterModels[id];

/** The stage model id of a monster kind. */
export const monsterModelId = (kind: MonsterKindId) => 'monster.' + kind;
