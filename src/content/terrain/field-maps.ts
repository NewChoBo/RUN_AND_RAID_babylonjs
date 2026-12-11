import type { TerrainSpec } from '#game/terrain/terrain.ts';
import type { MapStructureSpec } from '#game/structures/map-structures.ts';
import type { FlowHints } from '#game/terrain/flow-field.ts';
import type { MapDocument, MapRegion, MapSpawn } from '#game/terrain/map-document.ts';
import { readMapDocument } from '#game/terrain/map-document-io.ts';
import { fieldMapDocument, requireFieldMap } from './field-map-document.ts';
import type { TerrainProp } from './medieval-props.ts';
import { medievalVillage, villageProps } from './medieval-village.ts';
import { provingGround } from './proving-ground.ts';

/**
 * A map a field can stand on: its ground, the models placed on it and its colours. `props` are the
 * map's placements, in the same order, as models.
 */
export interface FieldMap {
  readonly battle?: {
    readonly elimination: boolean;
    readonly structures: readonly MapStructureSpec[];
  };
  readonly spec: TerrainSpec;
  readonly props: readonly TerrainProp[];
  /** sRGB hex of the raised ground, the walls, the ramps and the hazards drawn as boxes. */
  readonly look?: Partial<Record<'platform' | 'wall' | 'ramp' | 'pit' | 'mire', string>>;
  /** Named areas the map's events and spawns refer to. */
  readonly regions?: readonly MapRegion[];
  /** Every spawn, when the map has more than the player's, which `spec.spawn` is. */
  readonly spawns?: readonly MapSpawn[];
  /** Where the way-finding is told to go or not to go, beyond the terrain. */
  readonly navigation?: FlowHints;
}

/**
 * The shipped maps as map documents (docs/architecture/MAP.md), written from their definitions in
 * `proving-ground.ts` and `medieval-village.ts`. The game plays what it reads back from these.
 */
export const shippedMapDocuments = {
  proving: fieldMapDocument(
    { spec: provingGround, props: [] },
    { meta: { id: provingGround.id, name: 'Proving ground' } },
  ),
  village: fieldMapDocument(
    {
      spec: medievalVillage,
      props: villageProps,
      // Raised ground is rock: grey-brown cliffs and ramps of packed earth.
      look: { platform: '#7d7466', ramp: '#8a7a62', wall: '#5d574d' },
    },
    { meta: { id: medievalVillage.id, name: 'Medieval village' } },
  ),
} as const satisfies Record<string, MapDocument>;

export type FieldMapId = keyof typeof shippedMapDocuments;

export const fieldMaps: Readonly<Record<FieldMapId, FieldMap>> = {
  proving: requireFieldMap(readMapDocument(shippedMapDocuments.proving)),
  village: requireFieldMap(readMapDocument(shippedMapDocuments.village)),
};
export type FieldMapSource = FieldMapId | FieldMap;

export function resolveFieldMap(source?: FieldMapSource): FieldMap | undefined {
  return typeof source === 'string' ? fieldMaps[source] : source;
}
