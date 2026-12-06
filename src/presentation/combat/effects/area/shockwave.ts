import { easeOut, heldFade, spreadFrom } from '@run-and-raid/engine-core/runtime/envelope.ts';
import type { ShockwaveStyle } from '#content/combat/hero-fx/types.ts';

export interface ShockwaveRingSample {
  readonly radius: number;
  readonly thickness: number | undefined;
  /** The width of the ring in metres, when its style gives one. */
  readonly width: number | undefined;
  readonly color: string | undefined;
  readonly height: number;
  readonly opacity: number;
}

/**
 * The rings of a shockwave `age` ticks after it began, for a hit of `radius`. The wave leaves
 * fast and slows to a stop at the radius; a ring never runs past its own share of it. Without
 * motion the rings stand where they end up.
 */
export function sampleShockwave(
  style: ShockwaveStyle,
  radius: number,
  age: number,
  reducedMotion: boolean,
): ShockwaveRingSample[] {
  const growth = style.expandTicks > 0 ? Math.min(1, Math.max(0, age) / style.expandTicks) : 1;
  const spread =
    reducedMotion || style.expandTicks <= 0
      ? 1
      : spreadFrom(style.startScale, growth, style.drag ?? 2);
  const fade = heldFade(age, style.lifeTicks, style.holdTicks);
  return style.rings.map((ring) => {
    const own = ring.fadeTicks ? Math.max(0, 1 - age / ring.fadeTicks) : fade;
    return {
      radius: radius * spread * ring.radiusScale,
      thickness: ring.thickness,
      width: ring.width,
      color: ring.color,
      height:
        ring.height +
        (reducedMotion
          ? 0
          : (ring.rise ?? 0) * (1 - own) + (ring.startHeight ?? 0) * (1 - easeOut(growth))),
      opacity: own * ring.opacity,
    };
  });
}
