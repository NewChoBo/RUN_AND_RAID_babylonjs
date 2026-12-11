export const lightPatterns = [
  'halo',
  'glint',
  'haze',
  'mist',
  'status-spread',
  'fire-rim',
  'frost',
  'burst',
  'void',
  'gloom',
  'flame',
] as const;
export type LightPattern = (typeof lightPatterns)[number];

/**
 * How a pattern is laid over what is behind it. Light is added to it. Smoke and darkness cover
 * it, so they can make the picture darker.
 */
export const lightBlend = (pattern: LightPattern | undefined): 'normal' | 'add' =>
  pattern === 'mist' || pattern === 'void' || pattern === 'gloom' ? 'normal' : 'add';

export interface LightStyle {
  readonly color: string;
  readonly pattern: LightPattern;
  readonly opacity: number;
  /** Break up the light's edge and falloff. 0 is smooth, 1 is most irregular. */
  readonly roughness?: number;
}
