import type { BladeWaveStyle, SpeedLineStyle } from '#content/combat/hero-fx/types.ts';

/** How each form of blade is turned about the line it flies along, in radians. */
const rolls = { level: [0], upright: [Math.PI / 2], cross: [0.8, -0.8] } as const;
/** How far each half of a level blade sweeps back from the middle, in radians. */
const sweepBack = 0.3;

export interface BladeLens {
  /** Where the middle of this lens lies: metres behind the front of the blade, and to its right. */
  readonly back: number;
  readonly side: number;
  /** The lens before it is turned: from tip to tip, across its flat side, and front to back. */
  readonly span: number;
  readonly thickness: number;
  readonly depth: number;
  /** The turn about the line of flight, and the turn to the right of it. */
  readonly roll: number;
  readonly yaw: number;
  readonly color: string;
  readonly opacity: number;
}

/**
 * A blade wave that hits `hitHalfWidth` metres to either side, as smooth lenses: a thin bright
 * edge at the front and a softer, deeper body behind it. A level blade is a crescent: its two
 * halves meet at the front and sweep back to pointed tips. The speed lines are spread over the
 * length of the blade, so they stream back from the whole of it.
 */
export function sampleBladeWave(
  style: BladeWaveStyle,
  hitHalfWidth: number,
): {
  readonly lenses: readonly BladeLens[];
  readonly lines: SpeedLineStyle;
  /** The halo around the blade, facing the viewer, and the light it casts on the ground. */
  readonly glow: { readonly width: number; readonly height: number; readonly ground: number };
} {
  const half = style.form === 'upright' ? style.halfSpan : Math.max(style.halfSpan, hitHalfWidth);
  const parts = [
    { back: 0.42, span: 1, thickness: 1, depth: 1, color: style.bodyColor, opacity: 0.5 },
    { back: 0.14, span: 0.98, thickness: 0.8, depth: 0.3, color: style.color, opacity: 1 },
  ];
  const lenses: BladeLens[] = [];
  for (const part of parts) {
    const lens = {
      thickness: part.thickness * style.thickness,
      depth: part.depth * style.depth,
      color: part.color,
      opacity: part.opacity * style.opacity,
    };
    if (style.form === 'level')
      // Two halves, each from the middle of the front back to a tip.
      for (const hand of [-1, 1])
        lenses.push({
          ...lens,
          back: part.back * style.depth + (half / 2) * Math.tan(sweepBack),
          side: (hand * half) / 2,
          span: (part.span * half * 1.12) / Math.cos(sweepBack),
          roll: 0,
          yaw: hand * sweepBack,
        });
    else
      for (const roll of rolls[style.form])
        lenses.push({
          ...lens,
          back: part.back * style.depth,
          side: 0,
          span: part.span * 2 * half,
          roll,
          yaw: 0,
        });
  }
  // Along the blade: sideways for a level one, up and down for an upright one, both for a cross.
  const [across, upward] =
    style.form === 'level' ? [0.85, 0.03] : style.form === 'upright' ? [0.1, 0.85] : [0.6, 0.6];
  const wide = 1 + style.glow.reach;
  // The halo is as wide as the blade lies and as tall as it stands, and never a thin sliver.
  const least = 1.4;
  return {
    lenses,
    lines: { ...style.lines, spread: across * half, height: [-upward * half, upward * half] },
    glow: {
      width: Math.max(least, 2 * half * wide * (style.form === 'upright' ? 0 : 1)),
      height: Math.max(least, 2 * half * wide * (style.form === 'level' ? 0 : 1)),
      ground: Math.max(0.9, half * wide * (style.form === 'upright' ? 0 : 1)),
    },
  };
}
