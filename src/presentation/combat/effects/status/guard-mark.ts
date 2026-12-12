import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { GuardMarkStyle } from '#content/combat/hero-fx/types.ts';
import { hash01 } from '@run-and-raid/engine-core/runtime/hash.ts';

/** Points along a stroke, from one end to the other. */
const points = 9;
/** Ticks at 30 Hz over which the mark flashes as the guard is taken up. */
const takeUpTicks = 6;
/** Ticks at 30 Hz over which it dies away as the guard runs out. */
const letGoTicks = 4;

export interface GuardStroke {
  /** In the body's own frame: +z is where it faces, +x its right, y up from its feet. */
  readonly points: readonly Vec3[];
  readonly opacity: number;
}

export interface GuardMark {
  readonly strokes: readonly GuardStroke[];
  /** The glint as the guard is taken up, in the same frame. */
  readonly glint?: { readonly at: Vec3; readonly width: number; readonly opacity: number };
}

/**
 * The guard mark of a body that took up its guard `age` ticks ago and holds it for `left` more.
 * The strokes stand in front of the body and lean alternately one way and the other, so two of
 * them cross. Each catches the light anew every few ticks, on its own tick, so the mark is never
 * still; it flashes as the guard is taken up and dies away as it runs out.
 */
export function sampleGuardMark(
  style: GuardMarkStyle,
  seed: number,
  age: number,
  left: number,
): GuardMark {
  if (age < 0 || left <= 0) return { strokes: [] };
  const takeUp = Math.max(0, 1 - age / takeUpTicks);
  const held = Math.min(1, (age + 1) / 2, left / letGoTicks);
  const middle = (style.strokes - 1) / 2;
  const strokes = Array.from({ length: style.strokes }, (_, index): GuardStroke => {
    const own = age + hash01(seed, index * 5) * style.shimmerTicks;
    const round = Math.floor(own / style.shimmerTicks);
    const key = seed + 31 * round + 7 * index;
    // Never the same length or quite the same place twice.
    const reach = style.halfAngle * (0.7 + 0.3 * hash01(key, 1));
    const aside = 0.25 * style.halfAngle * (hash01(key, 2) - 0.5);
    const lean = style.lean * (index % 2 ? -1 : 1) * (0.8 + 0.4 * hash01(seed, index * 5 + 1));
    const level = style.height + style.spacing * (index - middle);
    return {
      points: Array.from({ length: points }, (_, step) => {
        const along = step / (points - 1) - 0.5;
        const around = aside + 2 * reach * along;
        return {
          x: Math.sin(around) * style.radius,
          y: level + lean * along,
          z: Math.cos(around) * style.radius,
        };
      }),
      opacity: Math.min(1, style.opacity * held * (0.5 + 0.5 * hash01(key, 3) + 0.8 * takeUp)),
    };
  });
  if (!takeUp) return { strokes };
  return {
    strokes,
    glint: {
      at: { x: 0, y: style.height, z: style.radius },
      width: style.glintWidth * (0.55 + 0.45 * (1 - takeUp)),
      opacity: takeUp,
    },
  };
}
