import {
  mapDocumentFormat,
  mapDocumentVersion,
  mapSpaceAxes,
  type MapAsset,
  type MapDocument,
  type MapPlacement,
} from '#game/terrain/map-document.ts';
import type { TerrainShape } from '#game/terrain/terrain.ts';
import { RAID_ARENA_SCENERY } from '#content/raid/arena/scenery.ts';
import { RAID_PARAPET, RAID_ROAD_WIDTH } from '#game/raid/raid-rules.ts';
import { raidArenaModels, raidArenaNodes } from './raid-arena-scenery.ts';

/**
 * The raid canyon as a map document (docs/architecture/MAP.md#레이드-협곡): what the course
 * draws when the match starts, with the rules that fit a still map. The raid itself still plays
 * from its own code; this is the canyon for tools and other engines.
 *
 * What a document cannot say stays out: the course flows past a wagon that stands still, so the
 * sections recycle and the paving snaps to the boss grid as the road moves; the falls' texture
 * runs; the stone takes a driver's classic finish.
 */

/** Height of the parapets' caps, from the bake's stonework. */
const parapetTop = 1.7;

/** The course as its scene places it at the first tick, standing on the road. */
export function raidArenaMapDocument(): MapDocument {
  const models = raidArenaModels();
  const nodes = raidArenaNodes(0, 0, 0);
  const assetOf = new Map<string, MapAsset>();
  for (const model of models) {
    // A document names the bare file; the game adds its cache-busting revision when it loads it.
    const file = model.url.replace(/\?.*$/, '');
    assetOf.set(model.id, {
      id: model.id,
      uri: file,
      ...(model.asset && { name: model.asset }),
      ...(model.shadows && { shadows: model.shadows }),
      ...(model.fog === false && { fog: false }),
      ...(model.keepOrigin && { keepOrigin: true }),
    });
  }
  const counts = new Map<string, number>();
  const placements = nodes.map((node): MapPlacement => {
    const index = counts.get(node.model) ?? 0;
    counts.set(node.model, index + 1);
    return {
      id: `${node.model.replace(/^raid\.arena\./, '')}-${index}`,
      asset: node.model,
      position: { ...node.position },
      yaw: node.yaw,
      scale: 1,
    };
  });
  // The course centred on the origin: the road and its parapets, as far as the sections reach.
  const { spanLength } = RAID_ARENA_SCENERY;
  const reach = Math.max(
    ...nodes
      .filter(({ model }) => model.endsWith('.rails'))
      .map(({ position }) => Math.abs(position.z) + spanLength / 2),
  );
  const parapet = RAID_ROAD_WIDTH / 2 + RAID_PARAPET.centreOffset;
  const halfX = parapet + RAID_PARAPET.postCapWidth / 2;
  const walls = [-1, 1].map((side): TerrainShape => ({
    kind: 'wall',
    x: side * parapet,
    z: 0,
    halfX: RAID_PARAPET.postCapWidth / 2,
    halfZ: reach,
    top: parapetTop,
  }));
  return {
    format: mapDocumentFormat,
    version: mapDocumentVersion,
    meta: {
      id: 'raid-canyon',
      name: 'Raid canyon',
      view: 'third',
      generator: 'run-and-raid raid arena',
    },
    space: {
      units: 'metre',
      axes: mapSpaceAxes,
      bounds: { minX: -halfX, maxX: halfX, minZ: -reach, maxZ: reach },
      base: 0,
      cell: 0.5,
    },
    visual: { assets: [...assetOf.values()], placements },
    rules: {
      ground: walls,
      bodies: [],
      spawns: [{ id: 'runners', position: { x: 0, y: 0, z: 0 }, ground: true }],
      regions: [
        {
          id: 'road',
          area: { kind: 'rect', x: 0, z: 0, halfX: RAID_ROAD_WIDTH / 2, halfZ: reach },
          tags: ['road'],
        },
      ],
      structures: [],
      scenario: { target: 0, limit: 0, events: [] },
      navigation: { radius: RAID_PARAPET.runnerClearance },
    },
  };
}
