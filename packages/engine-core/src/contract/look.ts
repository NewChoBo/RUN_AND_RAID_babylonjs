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

/**
 * A look profile for characters, as a `ModelSpec.finish`. With the `characterFinish` strength a
 * driver that registers it polishes the model's lit surfaces toward its values; a driver without
 * it draws the file's own materials.
 */
export const CHARACTER_SURFACES_FINISH = 'hero';

export interface CharacterSurfaces {
  /**
   * At full strength: highlights `highlight` times as strong and roughness down to `roughness`,
   * and the material `mask.material` takes the metal and roughness channels of the glTF
   * metal-roughness image at `mask.url` (`mask.asset` in engines that import their assets).
   */
  readonly surface: {
    readonly highlight: number;
    readonly roughness: number;
    readonly mask?: { readonly material: string; readonly url: string; readonly asset: string };
  };
}
