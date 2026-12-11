import type { MapAsset } from '#game/terrain/map-document.ts';
import type { TerrainCollider, TerrainPlacement } from '#game/terrain/terrain.ts';
import { medievalColliders } from './medieval-colliders.ts';

/**
 * KayKit Medieval Hexagon Pack models (CC0, public/assets/licenses), in their own units: the
 * centre and half extents of each model's footprint and the height of its top. One unit is one
 * hex tile's half width, so a map scales each model to metres where it places it.
 */
export const medievalModels = {
  barrel: { x: 0, z: 0, halfX: 0.1, halfZ: 0.1, height: 0.21 },
  blacksmith: { x: 0.01, z: 0.06, halfX: 0.64, halfZ: 0.62, height: 0.98 },
  castle: { x: 0, z: 0, halfX: 0.99, halfZ: 1.13, height: 3.98 },
  church: { x: 0, z: 0.02, halfX: 0.51, halfZ: 0.58, height: 1.65 },
  'crate-long': { x: 0, z: 0, halfX: 0.2, halfZ: 0.1, height: 0.15 },
  crate: { x: 0, z: 0, halfX: 0.11, halfZ: 0.11, height: 0.21 },
  'fence-stone': { x: -1, z: 0, halfX: 0.1, halfZ: 0.58, height: 0.22 },
  'fence-wood': { x: -1, z: 0, halfX: 0.05, halfZ: 0.58, height: 0.5 },
  flag: { x: 0, z: -0.11, halfX: 0.03, halfZ: 0.13, height: 0.28 },
  'hills-a': { x: 0.06, z: 0.04, halfX: 0.88, halfZ: 0.87, height: 0.79 },
  'home-a': { x: 0, z: -0.04, halfX: 0.4, halfZ: 0.43, height: 0.93 },
  'home-b': { x: 0, z: 0.01, halfX: 0.44, halfZ: 0.55, height: 1.28 },
  lumber: { x: 0, z: 0, halfX: 0.34, halfZ: 0.17, height: 0.21 },
  market: { x: 0, z: -0.06, halfX: 0.9, halfZ: 0.66, height: 0.98 },
  'mountain-a-grass': { x: 0.01, z: 0, halfX: 0.9, halfZ: 0.94, height: 1.5 },
  'mountain-a': { x: 0.01, z: 0, halfX: 0.9, halfZ: 0.94, height: 1.43 },
  'mountain-b': { x: 0.01, z: 0, halfX: 0.9, halfZ: 0.94, height: 1.77 },
  'mountain-c': { x: 0.03, z: -0.01, halfX: 0.88, halfZ: 1.01, height: 1.51 },
  'rock-a': { x: 0, z: -0.01, halfX: 0.15, halfZ: 0.14, height: 0.07 },
  'rock-b': { x: 0, z: 0, halfX: 0.14, halfZ: 0.12, height: 0.13 },
  'rock-c': { x: -0.01, z: -0.01, halfX: 0.17, halfZ: 0.17, height: 0.19 },
  'rock-d': { x: 0, z: 0, halfX: 0.14, halfZ: 0.12, height: 0.16 },
  ruin: { x: 0.05, z: -0.06, halfX: 0.77, halfZ: 0.65, height: 0.98 },
  sack: { x: 0, z: -0.01, halfX: 0.05, halfZ: 0.08, height: 0.06 },
  scaffolding: { x: 0.02, z: -0.03, halfX: 0.95, halfZ: 1.05, height: 1.3 },
  tavern: { x: -0.01, z: -0.04, halfX: 0.59, halfZ: 0.67, height: 1.4 },
  tent: { x: 0, z: 0, halfX: 0.26, halfZ: 0.26, height: 0.52 },
  'tower-a': { x: 0, z: 0, halfX: 0.5, halfZ: 0.58, height: 2.19 },
  'tower-b': { x: 0, z: 0, halfX: 0.6, halfZ: 0.69, height: 2.49 },
  'tree-a': { x: 0, z: -0.03, halfX: 0.29, halfZ: 0.27, height: 1.09 },
  'tree-b': { x: 0, z: 0, halfX: 0.34, halfZ: 0.36, height: 1.11 },
  'trees-a': { x: 0.01, z: 0.03, halfX: 0.88, halfZ: 0.91, height: 1.27 },
  'trees-b': { x: 0.02, z: -0.02, halfX: 0.92, halfZ: 0.97, height: 1.15 },
  'wall-corner': { x: -0.12, z: -0.35, halfX: 0.88, halfZ: 0.72, height: 1.1 },
  'wall-gate': { x: 0, z: 0.05, halfX: 1, halfZ: 0.45, height: 1.36 },
  wall: { x: 0, z: 0, halfX: 1, halfZ: 0.4, height: 1.1 },
  'weapon-rack': { x: 0, z: -0.01, halfX: 0.1, halfZ: 0.07, height: 0.24 },
  well: { x: 0.01, z: 0, halfX: 0.33, halfZ: 0.38, height: 0.83 },
  wheelbarrow: { x: 0, z: 0.04, halfX: 0.12, halfZ: 0.25, height: 0.19 },
  windmill: { x: 0, z: 0.03, halfX: 0.56, halfZ: 0.41, height: 1.38 },
} as const;
export type MedievalModel = keyof typeof medievalModels;

export const medievalModelUrl = (model: MedievalModel) => `./assets/terrain/medieval/${model}.glb`;

/** A model as a map document names it. */
export const medievalAssetId = (model: MedievalModel) => `medieval/${model}`;

/** A model as a map document lists it: its GLB and its footprint. */
export function medievalAsset(model: MedievalModel): MapAsset {
  return {
    id: medievalAssetId(model),
    uri: medievalModelUrl(model),
    bounds: { ...medievalModels[model] },
  };
}

/** The model a map document's asset id names, if it is one of these. */
export function medievalModelOf(asset: string): MedievalModel | undefined {
  const model = asset.startsWith('medieval/') ? asset.slice('medieval/'.length) : '';
  return Object.hasOwn(medievalModels, model) ? (model as MedievalModel) : undefined;
}

/**
 * How a model collides when it has no boxes baked from its mesh: `wall` for what nothing passes or
 * stands on, `platform` for what a body can jump onto, `none` for what bodies pass through, always.
 * `share` shrinks its footprint, so a tree stops bodies at its trunk, not its crown.
 */
const collision: Readonly<
  Partial<Record<MedievalModel, { kind: 'wall' | 'platform' | 'none'; share?: number }>>
> = {
  barrel: { kind: 'platform' },
  crate: { kind: 'platform' },
  'crate-long': { kind: 'platform' },
  lumber: { kind: 'platform' },
  sack: { kind: 'platform' },
  wheelbarrow: { kind: 'platform' },
  well: { kind: 'wall', share: 0.85 },
  'rock-a': { kind: 'platform', share: 0.8 },
  'rock-b': { kind: 'platform', share: 0.8 },
  'rock-c': { kind: 'platform', share: 0.75 },
  'rock-d': { kind: 'platform', share: 0.8 },
  'tree-a': { kind: 'wall', share: 0.2 },
  'tree-b': { kind: 'wall', share: 0.2 },
  'trees-a': { kind: 'wall', share: 0.5 },
  'trees-b': { kind: 'wall', share: 0.5 },
  tent: { kind: 'wall', share: 0.75 },
  flag: { kind: 'none' },
  'weapon-rack': { kind: 'wall' },
  'mountain-a': { kind: 'wall', share: 0.85 },
  'mountain-a-grass': { kind: 'wall', share: 0.85 },
  'mountain-b': { kind: 'wall', share: 0.85 },
  'mountain-c': { kind: 'wall', share: 0.85 },
  'hills-a': { kind: 'none' },
};
/** Buildings and walls stop bodies a little inside their outline, at their eaves. */
const buildingShare = 0.9;

/**
 * A model placed on a map. `turns`: quarter turns about the vertical, so its footprint stays
 * square to the map. `yaw`: a turn of the model alone, in radians, in place of `turns`. `y`: its
 * base, when it is not the ground under it. `colliders`: the boxes it takes up in metres, in place
 * of its model's own.
 */
export interface TerrainProp {
  readonly model: MedievalModel;
  readonly x: number;
  readonly z: number;
  readonly scale: number;
  readonly turns?: 0 | 1 | 2 | 3;
  readonly yaw?: number;
  readonly y?: number;
  readonly colliders?: readonly TerrainCollider[];
}

/** The yaw a prop's quarter turns give, in radians. */
export const propYaw = ({ turns = 0, yaw }: TerrainProp) => yaw ?? (turns * Math.PI) / 2;

/** The box a model takes up at `scale`, shrunk to `share` of its footprint, before it turns. */
export function modelBox(
  model: MedievalModel,
  scale: number,
  kind: TerrainCollider['kind'],
  share = 1,
): TerrainCollider {
  const bounds = medievalModels[model];
  return {
    x: bounds.x * scale,
    z: bounds.z * scale,
    halfX: bounds.halfX * scale * share,
    halfZ: bounds.halfZ * scale * share,
    height: bounds.height * scale,
    kind,
  };
}

/**
 * The boxes a model takes up at `scale`, baked from its mesh (`medieval-colliders.ts`): solid
 * where the model is solid and open where it is open, under an arch or a roof, and stood on
 * wherever its top is. Undefined for a model with none baked.
 */
function bakedColliders(model: MedievalModel, scale: number) {
  const rows = medievalColliders[model];
  return rows?.map(([x, z, halfX, halfZ, bottom, height]): TerrainCollider => ({
    x: x! * scale,
    z: z! * scale,
    halfX: halfX! * scale,
    halfZ: halfZ! * scale,
    bottom: bottom! * scale,
    height: height! * scale,
    kind: 'platform',
  }));
}

/** A prop as the terrain places it: where it stands and the boxes it takes up. */
export function propPlacement(prop: TerrainProp): TerrainPlacement {
  const rule = collision[prop.model] ?? { kind: 'wall', share: buildingShare };
  const colliders =
    prop.colliders ??
    (rule.kind === 'none'
      ? []
      : (bakedColliders(prop.model, prop.scale) ?? [
          modelBox(prop.model, prop.scale, rule.kind, rule.share),
        ]));
  return {
    x: prop.x,
    z: prop.z,
    ...(prop.turns && { turns: prop.turns }),
    ...(prop.y !== undefined && { y: prop.y }),
    colliders,
  };
}
