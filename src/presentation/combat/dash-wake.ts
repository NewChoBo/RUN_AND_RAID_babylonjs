import type { DashWakeStyle } from '#content/combat/hero-fx/types.ts';
import { sampleSpeedLines, type SpeedStreak } from './speed-lines.ts';

/** How far to the side of the mover's line a wake stays, in metres: about a shoulder. */
const clearOfBody = 0.26;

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
): SpeedStreak[] {
  if (elapsed < 0 || elapsed >= ticks) return [];
  const strength = Math.min(1, (elapsed + 1) / 2, (ticks - elapsed) / 3);
  const { streak, lines } = style;
  // The streak is a pair, one off each shoulder: seen from behind, a wake on the mover's own line
  // would cover the mover.
  const streaks: SpeedStreak[] = [-1, 1].map((shoulder) => ({
    near: 0.3,
    far: 0.3 + Math.min(streak.maxLength, speed * streak.seconds),
    side: shoulder * clearOfBody,
    height: streak.height,
    width: streak.width / 2,
    opacity: streak.opacity * strength,
  }));
  streaks.push(...sampleSpeedLines(lines, seed, elapsed, speed, clearOfBody, strength));
  return streaks;
}
