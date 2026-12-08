import type { TerrainSpec } from '#game/terrain/terrain.ts';
import type { MapStructureSpec } from '#game/structures/map-structures.ts';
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
}

export const fieldMaps = {
  proving: { spec: provingGround, props: [] },
  village: {
    spec: medievalVillage,
    props: villageProps,
    // Raised ground is rock: grey-brown cliffs and ramps of packed earth.
    look: { platform: '#7d7466', ramp: '#8a7a62', wall: '#5d574d' },
  },
} as const satisfies Record<string, FieldMap>;
export type FieldMapId = keyof typeof fieldMaps;
export type FieldMapSource = FieldMapId | FieldMap;

export function resolveFieldMap(source?: FieldMapSource): FieldMap | undefined {
  return typeof source === 'string' ? fieldMaps[source] : source;
}
