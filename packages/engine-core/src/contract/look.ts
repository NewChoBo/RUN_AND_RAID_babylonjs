/**
 * A look profile for scenery, as a `ModelSpec.finish`. A driver that registers it may light the
 * model's lit surfaces the way its classic, non-physical materials do, when the scene's lights
 * were tuned for those; a driver without it draws the model's own metallic-roughness materials.
 */
export const CLASSIC_SURFACES_FINISH = 'surfaces.classic';

export interface ClassicSurfaces {
  /** Specular colour as a share of the surface colour, for surfaces that are not matte. */
  readonly sheen: number;
}
