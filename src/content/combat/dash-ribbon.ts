import type { DashRibbonStyle } from './hero-fx/types.ts';

export const defaultDashRibbon = {
  curve: 0.33,
  flare: 0.42,
  trailTicks: 3,
  maxLength: 2,
  edges: [
    [0, 0.78, 0.92, 1, 0.8],
    [0.085, 0.92, 0.97, 1, 0.2],
  ],
} as const satisfies DashRibbonStyle;
