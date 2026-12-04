export const graphicsLevels = ['low', 'medium', 'high'] as const;
export type GraphicsLevel = (typeof graphicsLevels)[number];
export const graphicsStrengths = ['off', 'weak', 'medium', 'strong'] as const;
export type GraphicsStrength = (typeof graphicsStrengths)[number];
/** How far each strength moves a look from plain (0) to fully enhanced (1). */
export const graphicsStrengthScale = {
  off: 0,
  weak: 0.3,
  medium: 0.65,
  strong: 1,
} as const satisfies Record<GraphicsStrength, number>;

/**
 * Device and debug choices. The host reads them from its settings and passes them in; a driver
 * never reads device settings, media queries or the page address itself.
 */
export interface RenderOptions {
  readonly quality: GraphicsLevel;
  /** Which `LightingSpec.levels` entry to apply. */
  readonly strength: GraphicsStrength;
  /** Drawing-buffer pixels per input-space pixel. */
  readonly pixelRatio: number;
  readonly fpsLimit: number | null;
  readonly reducedMotion: boolean;
  /** Keep the drawing buffer readable for screenshots. */
  readonly capture: boolean;
  /** Comma-separated debug switches, such as look features to turn off for comparison. */
  readonly debug: string;
}
