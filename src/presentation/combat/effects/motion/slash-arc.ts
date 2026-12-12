import { easeOut, heldFade } from '@run-and-raid/engine-core/runtime/envelope.ts';
import type { SlashArcStyle } from '#content/combat/hero-fx/types.ts';
import { hash01 } from '@run-and-raid/engine-core/runtime/hash.ts';

// Enough pieces that the crescent reads as one curve and not as a string of beads.
const segments = 18;

export interface SlashArcPoint {
  /** Metres ahead of the cutter, to its right, and above its feet. */
  readonly ahead: number;
  readonly right: number;
  readonly up: number;
  /** The width of the crescent here, in metres. */
  readonly width: number;
  /** 0 where the cut began, 1 at its leading end. */
  readonly along: number;
}

export interface SlashArcLayer {
  readonly points: readonly SlashArcPoint[];
  readonly opacity: number;
  /** The main crescent is 0; its echoes count up from 1. */
  readonly layer: number;
  /** How far the crescent's plane leans to the right from lying flat, in radians. */
  readonly lean: number;
  /** The share of the width drawn at full strength. */
  readonly core: number;
}

/**
 * The crescents of a cut `age` ticks after it landed. `reach` is how far the hit reaches and
 * `sweep` the angle it covers. The leading end crosses the whole angle in the first third of the
 * life; then the crescent stands and wears away from the end where the cut began. Each echo is
 * thinner, a little nearer or farther, a moment later, and leans its own way. `turn` is the side
 * the cut comes from, 1 or -1.
 */
export function sampleSlashArc(
  style: SlashArcStyle,
  seed: number,
  age: number,
  reach: number,
  sweep: number,
  turn = 1,
): SlashArcLayer[] {
  const layers: SlashArcLayer[] = [];
  if (age < 0 || age >= style.ticks) return layers;
  for (let layer = 0; layer < style.layers; layer++) {
    const t = age / style.ticks - 0.07 * layer;
    if (t < 0 || t >= 1) continue;
    const echo = layer / Math.max(1, style.layers - 1);
    // The cut is drawn in fast, then eaten from its start.
    const head = easeOut(Math.min(1, t / 0.32), 3);
    const tail = t < 0.45 ? 0 : ((t - 0.45) / 0.55) ** 1.6;
    if (head - tail < 0.02) continue;
    const radius =
      reach * style.reachInRadii * (layer ? 0.82 + 0.4 * hash01(seed, layer * 5 + 1) : 1);
    const lean = style.tilt + (layer ? 0.35 * (2 * hash01(seed, layer * 5 + 2) - 1) : 0);
    const thickness = style.thickness * (layer ? 0.42 - 0.18 * echo : 1);
    const points: SlashArcPoint[] = [];
    for (let step = 0; step <= segments; step++) {
      const along = tail + ((head - tail) * step) / segments;
      const angle = turn * sweep * (along - 0.5);
      const side = Math.sin(angle) * radius;
      points.push({
        ahead: Math.cos(angle) * radius,
        right: side * Math.cos(lean),
        up: style.height + side * Math.sin(lean),
        // Widest in the middle of what is left of the cut, a point at both ends.
        width: thickness * Math.sin((Math.PI * step) / segments) ** 0.7,
        along,
      });
    }
    layers.push({
      points,
      opacity: style.opacity * heldFade(t, 1, 0.4) * (layer ? 0.7 - 0.25 * echo : 1),
      layer,
      lean,
      core: style.core ?? 0.7,
    });
  }
  return layers;
}
