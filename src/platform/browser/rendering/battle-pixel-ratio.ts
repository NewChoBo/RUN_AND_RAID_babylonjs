import type { GraphicsLevel } from '../device/battle-settings.ts';

const qualityScale = { high: 1, medium: 0.8, low: 0.6 } satisfies Record<GraphicsLevel, number>;

export function battlePixelRatio(
  width: number,
  height: number,
  density: number,
  quality: GraphicsLevel,
) {
  // Keep desktop at native density and cap high-density screens at 1080p and 2x.
  return (
    Math.max(1, Math.min(density, 2, Math.sqrt((1920 * 1080) / (width * height)))) *
    qualityScale[quality]
  );
}
