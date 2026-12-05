import { fadeOut } from '@run-and-raid/engine-core/runtime/envelope.ts';
import type { DashWakeStyle } from '#content/combat/hero-fx/types.ts';
import { scattered } from './scatter.ts';

/** How far to the side of the mover's line a wake stays, in metres: about a shoulder. */
const clearOfBody = 0.26;

export interface DashWakeStreak {
  /** Metres behind the mover where the streak begins and ends. */
  readonly near: number;
  readonly far: number;
  /** Metres to the side of the path, and above the ground. */
  readonly side: number;
  readonly height: number;
  readonly width: number;
  readonly opacity: number;
}

/**
 * The wake of a dash `elapsed` ticks into its `ticks`, for a mover going `speed` metres per
 * second: a long streak off each shoulder, and thin lines that each flick backward past the body
 * and are replaced. The whole wake comes up over the first ticks and dies over the last, so it
 * neither pops in nor is cut off.
 */
export function sampleDashWake(
  style: DashWakeStyle,
  seed: number,
  elapsed: number,
  ticks: number,
  speed: number,
): DashWakeStreak[] {
  if (elapsed < 0 || elapsed >= ticks) return [];
  const strength = Math.min(1, (elapsed + 1) / 2, (ticks - elapsed) / 3);
  const { streak, lines } = style;
  // The streak is a pair, one off each shoulder: seen from behind, a wake on the mover's own line
  // would cover the mover.
  const streaks: DashWakeStreak[] = [-1, 1].map((shoulder) => ({
    near: 0.3,
    far: 0.3 + Math.min(streak.maxLength, speed * streak.seconds),
    side: shoulder * clearOfBody,
    height: streak.height,
    width: streak.width / 2,
    opacity: streak.opacity * strength,
  }));
  const [shortest, longest] = lines.length;
  const [low, high] = lines.height;
  for (let index = 0; index < lines.count; index++) {
    // Each line runs on its own clock, so they do not all change on the same tick.
    const clock = elapsed + lines.lifeTicks * scattered(seed, index, lines.count).delay * 3;
    const round = Math.floor(clock / lines.lifeTicks);
    const t = clock / lines.lifeTicks - round;
    const { size, spare } = scattered(seed + 31 * (round + 1), index, lines.count);
    const length = (shortest + (longest - shortest) * spare(0)) * size;
    // It appears beside the body and is left behind at the mover's own speed.
    const near = 0.2 + (speed * lines.lifeTicks * t) / 30 / 2;
    streaks.push({
      near,
      far: near + length,
      // To one side or the other, never through the body.
      side:
        (spare(1) < 0.5 ? -1 : 1) *
        (clearOfBody + Math.max(0, lines.spread - clearOfBody) * Math.abs(2 * spare(1) - 1)),
      height: low + (high - low) * spare(2),
      width: lines.width * (0.6 + 0.4 * size),
      opacity: lines.opacity * strength * fadeOut(t) * (0.6 + 0.4 * size),
    });
  }
  return streaks;
}
