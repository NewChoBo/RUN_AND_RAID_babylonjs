/** The render resolution: a scale of the screen's own resolution, or `auto`. */
export type RenderResolution = number | 'auto';

/** The pixels `auto` draws at most: about 2560×1440. */
const autoPixels = 2560 * 1440;

export interface ScreenSize {
  /** The canvas in CSS pixels. */
  readonly width: number;
  readonly height: number;
  /** Device pixels per CSS pixel. */
  readonly density: number;
}

/**
 * Drawing-buffer pixels per CSS pixel: the screen's own density, up to 2, scaled by the player's
 * resolution. At 100% the picture is drawn at the screen's resolution. `auto` draws at the
 * screen's resolution up to about 1440p worth of pixels, and never below one pixel per CSS pixel.
 */
export function battlePixelRatio(
  { width, height, density }: ScreenSize,
  resolution: RenderResolution,
) {
  const native = Math.min(density, 2);
  if (resolution !== 'auto') return native * resolution;
  const area = width * height;
  if (!area) return native;
  return Math.min(native, Math.max(1, Math.sqrt(autoPixels / area)));
}
