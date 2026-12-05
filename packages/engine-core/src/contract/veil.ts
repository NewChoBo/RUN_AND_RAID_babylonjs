import type { CustomDraw, Draw } from './frame.ts';
import type { JsonValue } from './json.ts';

/**
 * The custom draw key of a veil: a sheet laid over the ground of a grid, darker in some cells than
 * others, such as the fog of war. A driver without it draws nothing for it.
 */
export const VEIL = 'veil';

/** The JSON part of a veil draw: where its cells lie. */
export interface VeilParams {
  /** Cell (c, r) has its centre at (minX + (c + 0.5) * cell, minZ + (r + 0.5) * cell). */
  readonly minX: number;
  readonly minZ: number;
  readonly cell: number;
  readonly columns: number;
  readonly rows: number;
  /** sRGB hex of the veil. */
  readonly color: string;
}

/** The same-process part of a veil draw. It never crosses a bridge. */
export interface VeilLocal {
  /** Ground height at each cell centre, index r * columns + c (rows from -Z to +Z). Fixed. */
  readonly heights: Float32Array;
  /** How dark each cell is, from 0 (clear) to 1 (the veil's colour), same index. */
  readonly shade: Float32Array;
  /** Rises each time `shade` changes. A driver uploads `shade` again only then. */
  readonly version: number;
}

export function veilDraw(params: VeilParams, local: VeilLocal): CustomDraw {
  return {
    kind: 'custom',
    key: VEIL,
    params: params as unknown as JsonValue,
    fallback: [],
    local,
  };
}

/** A veil draw's parts, for a driver that draws it. */
export function veilOf(draw: Draw) {
  return draw.kind === 'custom' && draw.key === VEIL
    ? { params: draw.params as unknown as VeilParams, local: draw.local as VeilLocal }
    : undefined;
}
