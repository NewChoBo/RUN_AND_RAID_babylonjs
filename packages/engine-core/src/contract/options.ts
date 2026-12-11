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

export const shadowModes = ['off', 'near', 'wide'] as const;
/** Sun shadows: none, cast near the camera, or cast over the wider shadow bounds. */
export type ShadowMode = (typeof shadowModes)[number];
export const metalModes = ['plain', 'polished', 'reflective'] as const;
/** Metal surfaces: as authored, with a polished highlight, or also with reflections and detail maps. */
export type MetalMode = (typeof metalModes)[number];

/**
 * Each look feature the host asks for. The host turns a preset or the player's own choices into
 * these values; a driver applies the ones it lists in `Capabilities.features` and ignores the rest.
 */
export interface GraphicsFeatures {
  readonly shadows: ShadowMode;
  /** HDR, bloom and vignette. */
  readonly postProcessing: boolean;
  /** Smooth edges, also where post-processing draws the scene into its own buffer first. */
  readonly antialiasing: boolean;
  /** Which `LightingSpec.levels` entry grades the light and colour. */
  readonly grading: GraphicsStrength;
  readonly rimLight: boolean;
  /** Normal-map relief of stone and ground, and how strong it is. */
  readonly surfaceRelief: GraphicsStrength;
  /** Material finish of heroes, and how strong it is. */
  readonly characterFinish: GraphicsStrength;
  readonly metals: MetalMode;
}
export type GraphicsFeature = keyof GraphicsFeatures;
export const graphicsFeatures = [
  'shadows',
  'postProcessing',
  'antialiasing',
  'grading',
  'rimLight',
  'surfaceRelief',
  'characterFinish',
  'metals',
] as const satisfies readonly GraphicsFeature[];

export const graphicsApis = ['webgpu', 'webgl'] as const;
export type GraphicsApi = (typeof graphicsApis)[number];

/**
 * Device and debug choices. The host reads them from its settings and passes them in; a driver
 * never reads device settings, media queries or the page address itself.
 */
export interface RenderOptions extends GraphicsFeatures {
  /** Drawing-buffer pixels per input-space pixel. */
  readonly pixelRatio: number;
  readonly fpsLimit: number | null;
  /**
   * The graphics interface to insist on, when the driver lists it in `Capabilities.apis`. `auto`
   * lets the driver choose. Read when the stage opens.
   */
  readonly api: GraphicsApi | 'auto';
  readonly reducedMotion: boolean;
  /** Keep the drawing buffer readable for screenshots. */
  readonly capture: boolean;
  /** Comma-separated debug switches, such as look features to turn off for comparison. */
  readonly debug: string;
}
