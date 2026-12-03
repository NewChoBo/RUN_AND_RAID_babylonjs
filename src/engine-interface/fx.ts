export type LightPattern = 'halo' | 'glint' | 'haze' | 'mist' | 'status-spread';

export interface LightStyle {
  readonly color: string;
  readonly pattern: LightPattern;
  readonly opacity: number;
}
