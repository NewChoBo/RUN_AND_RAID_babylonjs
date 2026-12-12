import {
  easeOut,
  fadeOut,
  flashOut,
  heldFade,
} from '@run-and-raid/engine-core/runtime/envelope.ts';
import { hash01 } from '@run-and-raid/engine-core/runtime/hash.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { fxLifeTicks, type HitBurstStyle, type HitKind } from '#content/combat/hero-fx/types.ts';
import { scattered } from './scatter.ts';

/**
 * A point of a hit burst, in metres from the contact: `ahead` along the way the hit went,
 * `side` across it in the same plane, and `lift` straight up.
 */
export interface HitPoint {
  readonly ahead: number;
  readonly side: number;
  readonly lift: number;
}

/**
 * One hit burst as plain values: what the code-drawn burst is sampled from, and what an effect
 * file would be played with in its place (docs/architecture/FX.md).
 */
export interface HitBurstInstance {
  /** Which burst it is: the kind of hit. */
  readonly kind: HitKind;
  /** The contact, in metres. */
  readonly position: Vec3;
  /** The way the hit went: `yaw` from +Z toward +X and `pitch` up from level, in radians. */
  readonly yaw: number;
  readonly pitch: number;
  /** Its size against a skill's hit (`hitBurstWeights`). */
  readonly scale: number;
  /** The colour of its pieces and mark, and a share of every opacity. */
  readonly tint: { readonly color: string; readonly opacity: number };
  readonly seed: number;
  /** Ticks at 30 Hz since the hit landed. */
  readonly ageTicks: number;
  /** Only the core shows: with reduced motion, or on a shield that soaked the hit up. */
  readonly coreOnly: boolean;
}

/** A point along a piece or a cut: `along` is 0 at its tail and 1 at its head. */
type HitTrailPoint = HitPoint & { readonly along: number };

/** One piece a hit throws, where it is now. */
export interface HitPiece {
  /** The path it has just come along, from its tail to where it is now. */
  readonly points: readonly HitTrailPoint[];
  /** 1, 0.62 or 0.36. */
  readonly size: number;
  /** How long and how thick the piece itself is, in metres. */
  readonly length: number;
  readonly width: number;
  readonly opacity: number;
  /** How far a tumbling piece has turned, in radians. */
  readonly spin: number;
  /** It flew off sideways or back, off the way of the hit: the first to go when many hits land. */
  readonly stray: boolean;
}

export type HitMark =
  | {
      readonly kind: 'cut';
      readonly points: readonly HitTrailPoint[];
      readonly width: number;
      readonly opacity: number;
    }
  | {
      readonly kind: 'puff' | 'tongue';
      readonly at: HitPoint;
      readonly width: number;
      readonly height: number;
      readonly opacity: number;
    };

/** A hit burst at one moment. */
export interface HitBurstSample {
  /** The flash at the contact, `width` along the way the hit went. Absent once it has gone out. */
  readonly core?: { readonly width: number; readonly height: number; readonly opacity: number };
  readonly mark?: HitMark;
  readonly pieces: readonly HitPiece[];
}

/**
 * Segments of a big piece's path: few, since each is a draw that crosses to the renderer. A small
 * piece, or a solid one that only needs its two ends, is one straight segment.
 */
const segments = 2;
const cutPoints = 6;
const arcPoints = 5;
/** Ticks an arc keeps its shape before it jumps to another. */
const flickerTicks = 2;

/**
 * Where a share `u` of the way through a soft spread lies, from -1 to 1: the spread two even
 * draws added together make, most likely in the middle and thinning to nothing at its edges.
 */
const bell = (u: number) => (u < 0.5 ? Math.sqrt(2 * u) : 2 - Math.sqrt(2 - 2 * u)) - 1;

/** How much longer a heavier hit's pieces live; nothing outlives a short element. */
const lifeFor = (ticks: number, weight: number) =>
  Math.min(fxLifeTicks.brief, ticks * Math.min(1.2, 0.8 + 0.2 * weight));

/**
 * The longest a burst of this style and weight shows anything, in ticks at 30 Hz. It is never
 * longer than a short element (docs/architecture/FX.md).
 */
export function hitBurstTicks(style: HitBurstStyle, weight: number) {
  return lifeFor(Math.max(style.core.ticks, style.spray.lifeTicks, style.mark?.ticks ?? 0), weight);
}

const point = (ahead: number, side: number, lift: number, along: number): HitTrailPoint => ({
  ahead,
  side,
  lift,
  along,
});

/**
 * A hit burst `ageTicks` after it landed, `scale` times its usual size (`hitBurstWeights`).
 * The core opens at once and goes out; the mark of its kind is drawn in and fades; the pieces
 * leave the contact mostly the way the hit went, each at its own angle from a soft spread around
 * it, a few strays sideways or back, each its own size and distance, after its own short delay,
 * bent its own way, some broken, falling or rising as the style says. Everything comes from
 * `seed`. With `coreOnly` only the core shows, and it does not grow.
 */
export function sampleHitBurst(
  style: HitBurstStyle,
  burst: Pick<HitBurstInstance, 'seed' | 'ageTicks' | 'scale' | 'coreOnly' | 'tint'>,
): HitBurstSample {
  const { seed, ageTicks: age, scale: weight, coreOnly: reducedMotion } = burst;
  const fade = burst.tint.opacity;
  const pieces: HitPiece[] = [];
  if (age < 0) return { pieces };
  const { core, spray, mark } = style;

  const coreLife = lifeFor(core.ticks, weight);
  let flash: HitBurstSample['core'];
  if (age < coreLife) {
    const t = age / coreLife;
    // Fully open within the first quarter of its life.
    const open = reducedMotion ? 1 : easeOut(Math.min(1, 4 * t));
    const width = weight * (core.width[0] + (core.width[1] - core.width[0]) * open);
    flash = {
      width,
      height: width * core.stretch,
      opacity: fade * core.opacity * flashOut(t, 1.5),
    };
  }
  if (reducedMotion) return flash ? { core: flash, pieces } : { pieces };

  // The whole spray leans a little its own way off the line of the hit.
  const axis = 0.3 * Math.min(1, spray.spread) * (hash01(seed, 1) - 0.5);
  // A line or a solid thins more slowly than its burst shrinks, so a light hit's still reads.
  const thick = Math.sqrt(weight);
  let drawn: HitMark | undefined;
  if (mark) {
    const life = lifeFor(mark.ticks, weight);
    const t = age / life;
    if (t < 1) {
      if (mark.kind === 'cut') {
        // A diagonal through the body that slants up or down along the hit, drawn in from one end.
        const slant = (hash01(seed, 2) < 0.5 ? 1 : -1) * (0.35 + 0.4 * hash01(seed, 3));
        const angle = axis + slant;
        const half = (weight * mark.length) / 2;
        const sag = 0.08 * half * (hash01(seed, 4) - 0.5);
        const reach = easeOut(Math.min(1, (age + 0.6) / 1.8));
        const points: HitTrailPoint[] = [];
        for (let index = 0; index < cutPoints; index++) {
          const along = index / (cutPoints - 1);
          const across = -half + 2 * half * reach * along;
          const bow = sag * (1 - (across / half) ** 2);
          points.push(
            point(
              0.05 + Math.cos(angle) * across - Math.sin(angle) * bow,
              Math.sin(angle) * across + Math.cos(angle) * bow,
              0,
              along,
            ),
          );
        }
        drawn = {
          kind: 'cut',
          points,
          width: thick * mark.width * (1 - 0.55 * t),
          opacity: fade * mark.opacity * heldFade(t, 1, 0.25),
        };
      } else if (mark.kind === 'puff') {
        const width =
          weight *
          (mark.width[0] + (mark.width[1] - mark.width[0]) * easeOut(Math.min(1, 2.5 * t)));
        drawn = {
          kind: 'puff',
          // Below the contact, spreading level whichever way the hit went.
          at: { ahead: 0.08 * weight, side: 0, lift: -0.3 * weight },
          width,
          height: width * mark.stretch,
          opacity: fade * mark.opacity * heldFade(t, 1, 0.2),
        };
      } else {
        drawn = {
          kind: 'tongue',
          at: { ahead: 0.15 * weight, side: 0, lift: 0.12 * weight * t },
          width: weight * mark.width * (1 - 0.25 * t),
          height: weight * mark.height * (0.55 + 0.45 * easeOut(Math.min(1, 3 * t))),
          opacity: fade * mark.opacity * heldFade(t, 1, 0.3),
        };
      }
    }
  }

  const life = lifeFor(spray.lifeTicks, weight);
  const count = Math.max(2, Math.round(spray.count * weight));
  const [shortest, longest] = spray.length;
  const farthest = weight * (spray.start + spray.reach);
  const arc = spray.form === 'arc';
  // An arc holds its shape for a moment, then jumps to another.
  const flicker = seed + 13 * Math.floor(age / flickerTicks);
  for (let index = 0; index < count; index++) {
    const piece = scattered(seed, index, count);
    const delay = piece.delay * life;
    const t = (age - delay) / (life * piece.end - delay);
    if (t < 0 || t >= 1) continue;
    // The way the hit went is where pieces are likeliest, not an edge they keep inside: the
    // pieces share a soft spread around it, each in its own slice of it, off the even spacing by
    // up to 40%, so that they scatter over all of it instead of bunching up where chance puts
    // them; the big ones lie a little nearer the way. A few strays fly off sideways or back,
    // smaller and fainter.
    const stray = hash01(seed + 101, index * 8 + 1) < spray.strays;
    const slice = (index + 0.5 + 0.8 * (hash01(seed + 101, index * 8 + 2) - 0.5)) / count;
    const heading = stray
      ? axis +
        (hash01(seed + 101, index * 8 + 4) < 0.5 ? 1 : -1) *
          (1.6 + 1.5 * hash01(seed + 101, index * 8 + 5))
      : axis + spray.spread * 2.4 * bell(slice) * (0.75 + 0.25 * piece.smallness);
    const size = stray ? 0.62 * piece.size : piece.size;
    const length = weight * (shortest + (longest - shortest) * piece.spare(0)) * size;
    const width = thick * spray.width * size;
    const strength = fade * spray.opacity * (0.6 + 0.4 * size) * (stray ? 0.55 : 1);
    // Each flies its own distance, so the outline is ragged.
    const range = 0.6 + 0.8 * hash01(seed + 101, index * 8 + 6);

    if (arc) {
      // An arc stands out of the contact and forks: every other one leaves the middle of the one
      // before it.
      const from = index % 2 && pieces.length ? pieces[pieces.length - 1]!.points[2]! : undefined;
      const reach =
        length * (0.6 + 0.4 * easeOut(Math.min(1, 3 * t))) + weight * spray.reach * range * t;
      const start = weight * spray.start;
      const points: HitTrailPoint[] = [];
      for (let step = 0; step < arcPoints; step++) {
        const along = step / (arcPoints - 1);
        const out = (from ? 0 : start) + reach * along;
        const jag = step && step < arcPoints - 1 ? 2 * hash01(flicker, index * 8 + step) - 1 : 0;
        const across = spray.bend * reach * jag;
        points.push(
          point(
            (from?.ahead ?? 0) + Math.cos(heading) * out - Math.sin(heading) * across,
            (from?.side ?? 0) + Math.sin(heading) * out + Math.cos(heading) * across,
            0,
            along,
          ),
        );
      }
      pieces.push({
        points,
        size,
        length: reach,
        width,
        opacity: strength * fadeOut(t) * (0.55 + 0.45 * hash01(flicker, index * 8 + 7)),
        spin: 0,
        stray,
      });
      continue;
    }

    // It leaves fast and slows; the small ones fly a little farther.
    const head = weight * (spray.start + spray.reach * range * (1.15 - 0.3 * size) * easeOut(t));
    const solid = spray.form === 'shard' || spray.form === 'chunk' || spray.form === 'drop';
    // A streak's tail catches up with its head as it dies; a solid piece trails a short wake.
    const trail = solid ? 0.6 * length : length * (1 - t * t);
    const tail = Math.max(Math.min(head, 0.5 * weight * spray.start), head - trail);
    const bend = spray.bend * (2 * piece.spare(1) - 1);
    const drop = weight * spray.fall * t * t;
    const steps = size === 1 && !solid ? segments : 1;
    const points: HitTrailPoint[] = [];
    for (let step = 0; step <= steps; step++) {
      const along = step / steps;
      const out = tail + (head - tail) * along;
      const turn = heading + (bend * out) / farthest;
      points.push(
        point(
          Math.cos(turn) * out,
          Math.sin(turn) * out,
          head > 0 ? -drop * (out / head) ** 2 : 0,
          along,
        ),
      );
    }
    const opacity = strength * heldFade(t, 1, 0.25);
    const spin =
      spray.form === 'chunk'
        ? 2 * Math.PI * piece.spare(1) + (piece.spare(2) < 0.5 ? 1 : -1) * 9 * easeOut(t)
        : 0;
    if (steps > 1 && piece.spare(2) < spray.breakChance) {
      // A gap where the piece skipped: the back half of its tail is all that shows behind it.
      const [tailPoint, middle] = points as [HitTrailPoint, HitTrailPoint];
      const gap = point(
        (tailPoint.ahead + middle.ahead) / 2,
        (tailPoint.side + middle.side) / 2,
        (tailPoint.lift + middle.lift) / 2,
        middle.along / 2,
      );
      pieces.push({
        points: [tailPoint, gap],
        size,
        length,
        width,
        opacity: 0.8 * opacity,
        spin,
        stray,
      });
      pieces.push({ points: points.slice(1), size, length, width, opacity, spin, stray });
    } else pieces.push({ points, size, length, width, opacity, spin, stray });
  }
  return { ...(flash && { core: flash }), ...(drawn && { mark: drawn }), pieces };
}
