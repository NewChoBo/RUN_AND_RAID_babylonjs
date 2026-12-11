import { RAID_ELECTRIC_GRID } from './boss-lightning.ts';

/**
 * How the raid course's baked scenery is laid out. The bake tool builds the models to these
 * measures and the scene places them by the same ones.
 */
export const RAID_ARENA_SCENERY = {
  /** One section of parapets, banks and falls; sections repeat along the road. */
  spanLength: 72,
  /** Sections in view at once. */
  sections: 4,
  /** Boss grid rows the paving covers. */
  roadRows: 65,
  /** The paving texture repeats every two grid rows. */
  pavingRepeat: RAID_ELECTRIC_GRID.depth * 2,
  /** The stone gate stands this far ahead of the runners, before the painted pass. */
  gateZ: 69,
  /** Specular colour of the glossier stone as a share of its colour, where a driver lights it. */
  sheen: 0.22,
  /** Where the baked models are served. */
  models: './assets/raid/arena/',
} as const;
