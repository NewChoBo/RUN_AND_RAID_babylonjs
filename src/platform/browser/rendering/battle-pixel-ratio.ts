/** Drawing-buffer pixels per CSS pixel for a canvas, scaled by the player's resolution scale. */
export function battlePixelRatio(width: number, height: number, density: number, scale: number) {
  // Keep desktop at native density and cap high-density screens at 1080p and 2x.
  return Math.max(1, Math.min(density, 2, Math.sqrt((1920 * 1080) / (width * height)))) * scale;
}
