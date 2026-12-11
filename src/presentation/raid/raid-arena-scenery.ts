import type { NodeFrame } from '@run-and-raid/engine-core/contract/frame.ts';
import { CLASSIC_SURFACES_FINISH } from '@run-and-raid/engine-core/contract/look.ts';
import type { ModelSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import { versionedModelUrl } from '#content/characters/catalogs/model-url.ts';
import { RAID_ARENA_SCENERY } from '#content/raid/arena/scenery.ts';
import { raidElectricRowZ } from '#game/raid/arena/raid-boss.ts';
import { RAID_HZ } from '#game/raid/raid-rules.ts';
import { raidRoadGridZ } from './raid-road-grid.ts';

/**
 * The raid course's scenery: models baked by tools/assets/bake-raid-arena.mjs, placed in world
 * metres, so every driver draws the same canyon.
 */
const { spanLength, sections, pavingRepeat, gateZ, sheen, models } = RAID_ARENA_SCENERY;

type Piece = 'rails' | 'banks' | 'falls' | 'causeway' | 'joints' | 'gate' | 'horizon';

const piece = (
  name: Piece,
  options: Pick<ModelSpec, 'instances' | 'shadows' | 'fog'> & { stone?: boolean } = {},
): ModelSpec => {
  const { stone, ...rest } = options;
  return {
    id: `raid.arena.${name}`,
    url: versionedModelUrl(`${models}raid-${name}.glb`),
    asset: `raid-${name}`,
    scale: 1,
    keepOrigin: true,
    // The scene's lights were tuned on the stone's classic look, where a driver has one.
    ...(stone && { finish: { key: CLASSIC_SURFACES_FINISH, params: { sheen } } }),
    ...rest,
  };
};

/** The models of the course. Sections of parapets, banks and falls repeat along the road. */
export const raidArenaModels = (): ModelSpec[] => [
  piece('rails', { instances: sections, stone: true }),
  // The banks stand beyond the shadowed strip around the road.
  piece('banks', { instances: sections, shadows: 'none', stone: true }),
  piece('falls', { instances: sections, shadows: 'none' }),
  piece('causeway', { shadows: 'receive', stone: true }),
  piece('joints', { shadows: 'none' }),
  piece('gate', { stone: true }),
  // The painted pass stands past the fog's end.
  piece('horizon', { shadows: 'none', fog: false }),
];

/** Node ids of the scenery. Runner nodes use their slots and decoys start at 100. */
const ARENA_NODE = 2000;
/** How fast the falls run, in texture repeats a second. */
const fallsFlow = 0.59;

const at = (id: number, name: Piece, z: number, extra: Partial<NodeFrame> = {}): NodeFrame => ({
  id,
  model: `raid.arena.${name}`,
  visible: true,
  position: { x: 0, y: 0, z },
  yaw: 0,
  ...extra,
});

/**
 * Place the scenery around the runners. Sections keep their road coordinates and are recycled
 * only behind the camera; the paving recentres by whole texture repeats so its stones and the
 * boss's grid cells stay in step. The far end of the canyon travels with the runners.
 */
export function raidArenaNodes(focusZ: number, roadTick: number, frameTick: number): NodeFrame[] {
  const origin = raidElectricRowZ(0, roadTick);
  const first = Math.floor((focusZ - origin) / spanLength + 0.5) - 1;
  const flow = { u: 0, v: (-(frameTick / RAID_HZ) * fallsFlow) % 1 };
  const nodes: NodeFrame[] = [];
  for (let i = 0; i < sections; i++) {
    const span = first + i;
    const slot = ((span % sections) + sections) % sections;
    const z = origin + span * spanLength;
    nodes.push(
      at(ARENA_NODE + slot, 'rails', z),
      at(ARENA_NODE + sections + slot, 'banks', z),
      at(ARENA_NODE + 2 * sections + slot, 'falls', z, { textureOffset: flow }),
    );
  }
  const paving = raidRoadGridZ(focusZ, origin, pavingRepeat) + 4 * pavingRepeat;
  const next = ARENA_NODE + 3 * sections;
  nodes.push(
    at(next, 'causeway', paving),
    at(next + 1, 'joints', paving),
    at(next + 2, 'gate', focusZ + gateZ),
    at(next + 3, 'horizon', focusZ),
  );
  return nodes;
}
