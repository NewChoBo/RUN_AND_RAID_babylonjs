import { heldFade } from '@run-and-raid/engine-core/runtime/envelope.ts';
import type { PillarLaneStyle } from '#content/combat/hero-fx/types.ts';
import { hash01 } from '@run-and-raid/engine-core/runtime/hash.ts';

/** A point on a pillar: metres above the ground, and metres to the side of and ahead of its middle. */
export interface PillarPoint {
  readonly up: number;
  readonly side: number;
  readonly forward: number;
}

export interface PillarLanes {
  /** How far along its line each pillar has moved, from 0 to 1. */
  readonly reach: number;
  /** How tall the pillars stand now, in metres. */
  readonly height: number;
  /** The strength of the glow, as wide as the hit, and of the spine. */
  readonly halo: number;
  /** The strength of the way ahead on the ground, before the pillars reach it. */
  readonly path: number;
  readonly core: number;
  /** For each pillar, its spine from foot to top, and the strands that fray around it. */
  readonly pillars: readonly {
    readonly spine: readonly PillarPoint[];
    readonly strands: readonly {
      readonly points: readonly PillarPoint[];
      readonly opacity: number;
    }[];
  }[];
}

const spineSegments = 8;

/**
 * Pillar lanes `age` ticks after the strike, for `lanes` lines. The pillars rise together at the
 * start, then leave it along their lines at an even pace, upright the whole way, and hold full
 * strength until they reach their ends. Each is electricity like a column the boss calls down: a
 * nearly straight bright spine, a glow and frayed strands, all redrawn every few ticks.
 */
export function samplePillarLanes(
  style: PillarLaneStyle,
  seed: number,
  age: number,
  lanes: number,
): PillarLanes | undefined {
  if (age < 0 || age >= style.lifeTicks) return;
  const hold = style.holdTicks ?? 0;
  const moved = age - hold;
  const reach = moved < 0 ? 0 : style.extendTicks > 0 ? Math.min(1, moved / style.extendTicks) : 1;
  // Full strength until the pillars have reached their ends, at least a third of their life.
  const fade = heldFade(
    age,
    style.lifeTicks,
    Math.max(style.lifeTicks / 3, hold + style.extendTicks),
  );
  const frame = Math.floor(age / style.flickerTicks);
  const half = style.width / 2;
  // While they stand together they climb to full height, quickly at first, then hold there.
  const rise = hold > 0 ? 1 - (1 - Math.min(1, (age + 1) / (0.6 * hold))) ** 2 : 1;
  const height = style.height * Math.max(0.25, rise);
  // Two scales of wander, as the boss's columns have; none at the foot, where it touches down.
  const wander = (key: number, index: number, amount: number) => {
    const share = index / spineSegments;
    const settle = Math.min(1, share / 0.15);
    return (
      half *
      amount *
      settle *
      ((2 * hash01(key, index) - 1) * 0.67 + (2 * hash01(key + 31, index) - 1) * 0.33)
    );
  };
  const path = (key: number, offset: number, amount: number) =>
    Array.from({ length: spineSegments + 1 }, (_, index) => ({
      up: (height * index) / spineSegments,
      side: offset + wander(key, index, amount),
      forward: wander(key + 17, index, amount / 2),
    }));
  const flicker = 0.85 + 0.15 * hash01(seed + 5, frame);
  return {
    reach,
    height,
    halo: style.opacity * fade * flicker,
    path: style.path ? style.path.opacity * Math.min(1, (age + 1) / style.path.fadeInTicks) : 0,
    core: fade,
    pillars: Array.from({ length: lanes }, (_, lane) => {
      const key = seed + 53 * frame + 7 * lane;
      return {
        spine: path(key, 0, style.jag),
        strands: Array.from({ length: style.strands }, (_, strand) => {
          const sign = strand % 2 === 0 ? 1 : -1;
          const offset = sign * half * (0.25 + 0.4 * hash01(key + 3, strand));
          return {
            points: path(key + 11 * (strand + 1), offset, 2 * style.jag),
            opacity: fade * (0.55 + 0.45 * hash01(key + 9, strand)),
          };
        }),
      };
    }),
  };
}
