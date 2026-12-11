/**
 * Drawing-buffer pixels per CSS pixel: the screen's own density, up to 2, scaled by the player's
 * resolution scale. At 100% the picture is drawn at the screen's resolution.
 */
export function battlePixelRatio(density: number, scale: number) {
  return Math.min(density, 2) * scale;
}
