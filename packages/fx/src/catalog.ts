import type { EffectDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { EffectFile, EffectSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';

/** Authored effects keep time in 60ths of a second, as their editor does. */
export const effectFrameRate = 60;

/**
 * What an effect is for. An id begins with its kind (`hit/spark`), so one file serves every caller
 * that needs that kind. `signature` holds one-off shapes, named by the shape; `shared` holds pieces
 * that other effects are built from.
 */
export const effectKinds = ['hit', 'projectile', 'area', 'aura', 'signature', 'shared'] as const;
export type EffectKind = (typeof effectKinds)[number];

/** sRGB hex and opacity multiplied into every particle. */
export type EffectTint = NonNullable<EffectDraw['tint']>;

/**
 * One effect file, made white or grey, about 1 m across and facing +Z, so that each caller sets
 * its colour, size, turn and seed.
 */
export interface EffectElement {
  /** `<kind>/<name>`, such as `hit/spark`. The name says the shape, never who uses it. */
  readonly id: string;
  readonly kind: EffectKind;
  /** How long it plays, in 60ths of a second. */
  readonly length: number;
  /** The same effect in each format some engine plays. */
  readonly files: readonly EffectFile[];
  /** Who made it and under which licence. */
  readonly source: string;
}

/** One element of a recipe, placed against the playing. */
export interface EffectRecipePart {
  /** An `EffectElement.id`. */
  readonly element: string;
  /** Metres from the playing's place, turned and scaled with it. */
  readonly offset?: Vec3;
  /** 60ths of a second after the recipe begins. */
  readonly delay?: number;
  /** Times the playing's scale. */
  readonly scale?: number;
  /** Multiplied into the playing's tint. */
  readonly tint?: EffectTint;
}

/** Elements played together as one effect, such as a ring, a flash and embers for a blast. */
export interface EffectRecipe {
  /** `<kind>/<name>`, as an element's. */
  readonly id: string;
  readonly parts: readonly EffectRecipePart[];
}

/** Every effect a game can play. Element and recipe ids share one name space. */
export interface EffectCatalog {
  readonly elements: readonly EffectElement[];
  readonly recipes: readonly EffectRecipe[];
}

/** The stage's view of an element: its files by format. */
export const effectSpec = ({ id, files }: EffectElement): EffectSpec => ({ id, files });
