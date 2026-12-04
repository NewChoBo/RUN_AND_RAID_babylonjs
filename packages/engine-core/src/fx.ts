export type LightPattern =
  'halo' | 'glint' | 'haze' | 'mist' | 'status-spread' | 'fire-rim' | 'frost' | 'burst';

export interface LightStyle {
  readonly color: string;
  readonly pattern: LightPattern;
  readonly opacity: number;
  /** Break up the light's edge and falloff. 0 is smooth, 1 is most irregular. */
  readonly roughness?: number;
}
