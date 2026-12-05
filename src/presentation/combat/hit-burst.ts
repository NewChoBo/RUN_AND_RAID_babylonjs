import { easeOut, fadeOut, flashOut } from '@run-and-raid/engine-core/runtime/envelope.ts';
import type { HitBurstStyle } from '#content/combat/hero-fx/types.ts';
import { scattered } from './scatter.ts';

export interface HitBurst {
  /** The flash on the body. Absent once it has gone out. */
  readonly flash?: { readonly width: number; readonly opacity: number };
  /**
   * Rays in the plane that faces the viewer: each runs from `from` to `to` metres out of the
   * body in the direction `angle`, where 0 is up and a quarter turn is to the right.
   */
  readonly rays: readonly {
    readonly angle: number;
    readonly from: number;
    readonly to: number;
    readonly width: number;
    readonly opacity: number;
  }[];
}

/**
 * The burst of a hit `age` ticks after it landed, `weight` times its usual size. The flash opens
 * and goes out at once; the rays leave fast and slow, each for its own time, and their tails
 * catch up with their heads.
 */
export function sampleHitBurst(
  style: HitBurstStyle,
  seed: number,
  age: number,
  weight: number,
): HitBurst {
  if (age < 0) return { rays: [] };
  const { flash, rays } = style;
  const opening = age / flash.ticks;
  const count = Math.max(3, Math.round(rays.count * weight));
  const [shortest, longest] = rays.length;
  return {
    flash:
      opening < 1
        ? {
            width: weight * (flash.width[0] + (flash.width[1] - flash.width[0]) * opening),
            opacity: style.opacity * flashOut(opening, 1.5),
          }
        : undefined,
    rays: Array.from({ length: count }, (_, index) => {
      const { angle, size, end, spare } = scattered(seed, index, count);
      const t = age / (rays.lifeTicks * end);
      const head =
        weight * (rays.start + rays.drift * easeOut(t)) +
        weight * (shortest + (longest - shortest) * spare(0)) * size;
      return {
        angle,
        // The tail starts at the body and has caught up with the head by the end.
        from: weight * rays.start + (head - weight * rays.start) * Math.min(1, t) ** 1.5,
        to: head,
        width: rays.width * (0.6 + 0.4 * size),
        opacity: t < 1 ? style.opacity * fadeOut(t) * (0.6 + 0.4 * size) : 0,
      };
    }).filter(({ opacity }) => opacity > 0),
  };
}
