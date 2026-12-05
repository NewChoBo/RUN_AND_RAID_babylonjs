import type { TerrainShape, TerrainSpec } from '#game/terrain/terrain.ts';
import type { TerrainProp } from './medieval-props.ts';
import { medievalVillage, villageGround, villageProps } from './medieval-village.ts';
import { provingGround } from './proving-ground.ts';

/** A map a field can stand on: its ground, the models placed on it and its colours. */
export interface FieldMap {
  readonly spec: TerrainSpec;
  readonly props: readonly TerrainProp[];
  /** The shapes drawn as boxes: all of them when absent. Solid models are drawn as themselves. */
  readonly drawn?: readonly TerrainShape[];
  /** sRGB hex of the raised ground, the walls, the ramps and the hazards drawn as boxes. */
  readonly look?: Partial<Record<'platform' | 'wall' | 'ramp' | 'pit' | 'mire', string>>;
}

export const fieldMaps = {
  proving: { spec: provingGround, props: [] },
  village: {
    spec: medievalVillage,
    props: villageProps,
    drawn: villageGround,
    // Raised ground is rock: grey-brown cliffs and ramps of packed earth.
    look: { platform: '#7d7466', ramp: '#8a7a62', wall: '#5d574d' },
  },
} as const satisfies Record<string, FieldMap>;
export type FieldMapId = keyof typeof fieldMaps;
