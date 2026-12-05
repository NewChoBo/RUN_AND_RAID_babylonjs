import { swell } from '@run-and-raid/engine-core/runtime/envelope.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { GatheringStyle } from '#content/combat/hero-fx/types.ts';
import { scattered } from './scatter.ts';

export interface Gathering {
  /** Streaks from tail to head, relative to the caster's feet. The head is nearer the caster. */
  readonly streaks: readonly {
    readonly from: Vec3;
    readonly to: Vec3;
    readonly width: number;
    readonly opacity: number;
  }[];
  /** The closing ring. Absent once it has closed. */
  readonly ring?: { readonly radius: number; readonly opacity: number };
  /** How far the windup has run, from 0 to 1. */
  readonly progress: number;
}

/**
 * A gathering `age` ticks into a windup of `ticks`, for a burst that will reach `radius`. Each
 * streak starts at the edge of the reach, in its own direction and on its own clock, and is
 * drawn in faster the nearer it comes. Few and faint at first, they are at full strength when
 * the windup ends. The ring closes slowly, then all at once.
 */
export function sampleGathering(
  style: GatheringStyle,
  seed: number,
  age: number,
  ticks: number,
  radius: number,
): Gathering {
  if (age < 0 || age >= ticks) return { streaks: [], progress: age < 0 ? 0 : 1 };
  const progress = age / ticks;
  const strength = 0.35 + 0.65 * progress;
  const [shortest, longest] = style.length;
  const [low, high] = style.height;
  const streaks = Array.from({ length: style.count }, (_, index) => {
    const own = age + style.lifeTicks * scattered(seed, index, style.count).delay * 3;
    const round = Math.floor(own / style.lifeTicks);
    const t = own / style.lifeTicks - round;
    const { angle, size, spare } = scattered(seed + 31 * (round + 1), index, style.count);
    // Slow away from the edge, fast into the body.
    const head = radius * (1 - t * t) * (0.7 + 0.3 * spare(0));
    const length = (shortest + (longest - shortest) * spare(1)) * size * (0.4 + 0.6 * t);
    const tail = head + length;
    const at = (distance: number): Vec3 => ({
      x: Math.sin(angle) * distance,
      y: low + (high - low) * (1 - Math.min(1, distance / radius)),
      z: Math.cos(angle) * distance,
    });
    return {
      from: at(tail),
      to: at(head),
      width: style.width * (0.6 + 0.4 * size),
      opacity: style.opacity * swell(t) * strength,
    };
  });
  return {
    streaks,
    ring: style.ring && {
      radius: radius * (1 - 0.92 * progress ** 3),
      opacity: style.ring.opacity * (0.4 + 0.6 * progress),
    },
    progress,
  };
}
