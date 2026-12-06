import { easeOut, flashOut, heldFade } from '@run-and-raid/engine-core/runtime/envelope.ts';
import type { LightLaneStyle } from '#content/combat/hero-fx/types.ts';
import { chance } from './scatter.ts';

export interface LightLanes {
  /** How far along its line each lane has reached, from 0 to 1. */
  readonly reach: number;
  /** The strength of the band, of the line down its middle, and of the column. */
  readonly band: number;
  readonly core: number;
  readonly column: number;
  /**
   * The bolt of each lane: points as a share of the lane's length, metres to its side, and metres
   * above the ground.
   */
  readonly bolts: readonly {
    readonly points: readonly { along: number; side: number; up: number }[];
    readonly opacity: number;
  }[];
}

/**
 * Light lanes `age` ticks after the strike, for `lanes` lines. The lanes shoot out fast and stand
 * at full strength for a third of their life; the column is brightest at the strike. Each bolt
 * runs the length its lane has reached, kinked, and jumps to a new path every few ticks, on its
 * own tick.
 */
export function sampleLightLanes(
  style: LightLaneStyle,
  seed: number,
  age: number,
  lanes: number,
): LightLanes | undefined {
  if (age < 0 || age >= style.lifeTicks) return;
  const reach = style.extendTicks > 0 ? easeOut(Math.min(1, age / style.extendTicks)) : 1;
  const fade = heldFade(age, style.lifeTicks);
  const bolt = style.bolts;
  return {
    reach,
    band: style.opacity * fade,
    core: Math.min(1, 1.6 * style.opacity) * fade,
    column: (style.column?.opacity ?? 0) * flashOut(age / style.lifeTicks, 1.3),
    bolts: bolt
      ? Array.from({ length: lanes }, (_, lane) => {
          const own = age + chance(seed, lane * 3) * bolt.everyTicks;
          const round = Math.floor(own / bolt.everyTicks);
          const key = seed + 53 * round + 7 * lane;
          return {
            points: Array.from({ length: bolt.kinks + 2 }, (_, index) => {
              const end = index === 0 || index === bolt.kinks + 1;
              return {
                along: (reach * index) / (bolt.kinks + 1),
                side: end ? 0 : bolt.stray * (2 * chance(key, index * 2) - 1),
                up: bolt.height + (end ? 0 : bolt.stray * (2 * chance(key, index * 2 + 1) - 1)),
              };
            }),
            opacity:
              bolt.opacity * fade * (0.45 + 0.55 * flashOut(own / bolt.everyTicks - round, 1.5)),
          };
        })
      : [],
  };
}
