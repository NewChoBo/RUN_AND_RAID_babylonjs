import { fadeOut } from '@run-and-raid/engine-core/runtime/envelope.ts';
import type { SpeedLineStyle } from '#content/combat/hero-fx/types.ts';
import { scattered } from '../scatter.ts';

export interface SpeedStreak {
  /** Metres behind the mover where the streak begins and ends. */
  readonly near: number;
  readonly far: number;
  /** Metres to the side of the path, and above the ground or the mover's own height. */
  readonly side: number;
  readonly height: number;
  readonly width: number;
  readonly opacity: number;
}

/**
 * The speed lines of something going `speed` metres per second, `clock` ticks into its run. Each
 * line appears beside the mover, is left behind at the mover's own speed and is replaced, on its
 * own clock, so they never change together. They keep `clear` metres to the side of the mover's
 * own line, so they pass it instead of covering it.
 */
export function sampleSpeedLines(
  lines: SpeedLineStyle,
  seed: number,
  clock: number,
  speed: number,
  clear: number,
  strength = 1,
): SpeedStreak[] {
  const [shortest, longest] = lines.length;
  const [low, high] = lines.height;
  return Array.from({ length: lines.count }, (_, index) => {
    const own = clock + lines.lifeTicks * scattered(seed, index, lines.count).delay * 3;
    const round = Math.floor(own / lines.lifeTicks);
    const t = own / lines.lifeTicks - round;
    const { size, spare } = scattered(seed + 31 * (round + 1), index, lines.count);
    const near = 0.2 + (speed * lines.lifeTicks * t) / 60;
    return {
      near,
      far: near + (shortest + (longest - shortest) * spare(0)) * size,
      side:
        (spare(1) < 0.5 ? -1 : 1) *
        (clear + Math.max(0, lines.spread - clear) * Math.abs(2 * spare(1) - 1)),
      height: low + (high - low) * spare(2),
      width: lines.width * (0.6 + 0.4 * size),
      opacity: lines.opacity * strength * fadeOut(t) * (0.6 + 0.4 * size),
    };
  });
}
