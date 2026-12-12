import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { easeOut } from '@run-and-raid/engine-core/runtime/envelope.ts';
import type { BladeWaveStyle, SpeedLineStyle } from '#content/combat/hero-fx/types.ts';
import { hash01 } from '@run-and-raid/engine-core/runtime/hash.ts';

/** How far each half of a level blade sweeps back from the middle, in radians. */
const sweepBack = 0.42;
/** How far a fang leans the way it travels, in radians. */
const fangLean = 0.14;

export function bladeWaveAtDistance(style: BladeWaveStyle, metres: number): BladeWaveStyle {
  if (!style.growth) return style;
  const { distance, endScale } = style.growth;
  const scale = 1 + (endScale - 1) * easeOut(metres / distance);
  return {
    ...style,
    halfSpan: style.halfSpan * scale,
    depth: style.depth * scale,
    thickness: style.thickness * scale,
    height: style.height * scale,
  };
}

export interface BladeLens {
  /** A lens for a flat blade, a cone for a fang. */
  readonly shape: 'sphere' | 'cone';
  /**
   * Where the middle of this piece lies: metres behind the front of the blade, to its right, and
   * above the height of the blade.
   */
  readonly back: number;
  readonly side: number;
  readonly up: number;
  /** Its size before it is turned: across the flight, upward, and along the flight. */
  readonly size: Vec3;
  /** The turn about the line of flight, to the right of it, and tipping its top forward. */
  readonly roll: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly color: string;
  readonly opacity: number;
}

interface BladeRibbon {
  readonly points: Vec3[];
  readonly offsets: Vec3[];
  readonly color: string;
  readonly opacity: number;
}

/** Sag from the leading point at a given angle along the curved edge. */
function crescentSetback(depth: number, cosine: number) {
  return (1 - cosine) * depth * 1.55;
}

function crescentRibbons(style: BladeWaveStyle, half: number): BladeRibbon[] {
  if (style.form === 'buriedCrescent') {
    // Both faces meet on the flight axis. The bevel keeps the blade visible from behind.
    return [-1, 1].map((side) => {
      const face: BladeRibbon = {
        points: [],
        offsets: [],
        color: style.bodyColor,
        opacity: style.opacity,
      };
      for (let i = 0; i <= 32; i++) {
        const angle = (i / 32 - 0.5) * Math.PI;
        const arc = i === 0 || i === 32 ? 0 : Math.cos(angle);
        const crest = -style.depth * (1 - arc);
        const up = half * Math.sin(angle);
        // The blade breaks the ground at its broadest point and narrows to its upper tip.
        const taper =
          up < -style.height
            ? (up + half) / (half - style.height)
            : (half - up) / (half + style.height);
        const offset = {
          x: (side * style.thickness * taper) / 4,
          y: 0,
          z: -style.depth * 0.25 * taper,
        };
        face.points.push({ x: offset.x, y: up, z: crest + offset.z });
        face.offsets.push(offset);
      }
      return face;
    });
  }
  const body: BladeRibbon = {
    points: [],
    offsets: [],
    color: style.bodyColor,
    opacity: 0.72 * style.opacity,
  };
  const edge: BladeRibbon = { points: [], offsets: [], color: style.color, opacity: style.opacity };
  // Adjacent bands share their edges. Fade the wake along the flight direction.
  const wakeBands: BladeRibbon[] = [];
  const wake = style.wake;
  if (wake)
    for (let band = 0; band < 6; band++)
      wakeBands.push({
        points: [],
        offsets: [],
        color: wake.color,
        opacity: style.opacity * wake.opacity * (1 - band / 6) ** 2,
      });
  for (let i = 0; i <= 32; i++) {
    const angle = (i / 32 - 0.5) * Math.PI;
    const span = half * Math.sin(angle);
    const arc = i === 0 || i === 32 ? 0 : Math.cos(angle);
    const crest = -crescentSetback(style.depth, arc);
    const y = style.thickness * arc;
    // The inner curve bows towards the outer curve until the two meet at each tip.
    const belly = style.depth * 0.72 * arc ** 2;
    for (const ribbon of [body, edge]) {
      const width = belly * (ribbon === body ? 0.5 : 0.1);
      const offset = { x: 0, y: 0, z: width };
      ribbon.offsets.push(offset);
      ribbon.points.push({ x: span, y, z: crest - width });
    }
    if (wake) {
      const step = (wake.length * arc ** 2) / wakeBands.length;
      for (const [band, ribbon] of wakeBands.entries()) {
        const back = (band + 0.5) * step;
        ribbon.points.push({ x: span, y: y - back * 0.22, z: crest - belly - back });
        ribbon.offsets.push({ x: 0, y: step * 0.11, z: step / 2 });
      }
    }
  }
  if (style.form !== 'cross') return [...wakeBands, body, edge];
  // A narrow bevel gives each forward-facing edge a visible surface even straight down the lane.
  const bevel: BladeRibbon = { points: [], offsets: [], color: edge.color, opacity: edge.opacity };
  for (const [i, point] of edge.points.entries()) {
    const tip = edge.offsets[i]!;
    const rise = 1.45 * tip.z;
    bevel.offsets.push({ x: 0, y: rise, z: tip.z });
    bevel.points.push({ x: point.x, y: point.y - rise, z: point.z });
  }
  const blades = [body, edge, bevel];
  // Turn the second copy about the common crest so the two cutting edges meet exactly.
  const axis = style.thickness;
  return [
    ...blades,
    ...blades.map((ribbon) => ({
      ...ribbon,
      points: ribbon.points.map(({ x, y, z }) => ({ x: axis - y, y: axis + x, z })),
      offsets: ribbon.offsets.map(({ x, y, z }) => ({ x: -y, y: x, z })),
    })),
  ];
}

/**
 * A blade wave that hits `hitHalfWidth` metres to either side, as smooth shapes: a thin bright
 * edge at the front and a softer, deeper body behind it. A level blade is a crescent: its two
 * halves meet at the front and sweep back to pointed tips. A fang stands on the ground on a
 * broad base, leaning the way it goes, with a smaller fang in its wake; no two fangs are the
 * same height. The speed lines spread over the length of the blade, and for a fang they run
 * along the ground.
 */
export function sampleBladeWave(
  style: BladeWaveStyle,
  hitHalfWidth: number,
  seed = 0,
): {
  readonly lenses: readonly BladeLens[];
  readonly ribbons: readonly BladeRibbon[];
  readonly lines: SpeedLineStyle;
  /** How far behind the front of the blade the speed lines leave it, in metres. */
  readonly linesFrom: number;
  readonly setbackAt: (side: number) => number;
  /** The halo around the blade, facing the viewer, and the light it casts on the ground. */
  readonly glow: { readonly width: number; readonly height: number; readonly ground: number };
} {
  const level = style.form === 'level' || style.form === 'crescent';
  const flat = level || style.form === 'cross';
  const half = flat ? Math.max(style.halfSpan, hitHalfWidth) : style.halfSpan;
  const parts = [
    { back: 0.42, span: 1, thickness: 1, depth: 1, color: style.bodyColor, opacity: 0.5 },
    { back: 0.14, span: 0.98, thickness: 0.8, depth: 0.3, color: style.color, opacity: 1 },
  ];
  const lenses: BladeLens[] = [];
  let ribbons: BladeRibbon[] = [];
  if (style.form === 'crescent' || style.form === 'buriedCrescent' || style.form === 'cross') {
    ribbons = crescentRibbons(style, half);
  } else if (style.form === 'fang') {
    const tall = 2 * half * (0.82 + 0.36 * hash01(seed, 1));
    // The fang itself, its bright leading edge, and a smaller one that follows it.
    for (const piece of [
      { back: 0.5, height: 1, depth: 1, thickness: 1, color: style.bodyColor, opacity: 0.5 },
      { back: 0.16, height: 0.97, depth: 0.32, thickness: 0.5, color: style.color, opacity: 1 },
      { back: 1.25, height: 0.6, depth: 0.8, thickness: 0.8, color: style.bodyColor, opacity: 0.4 },
    ]) {
      const height = tall * piece.height;
      lenses.push({
        shape: 'cone',
        back: piece.back * style.depth,
        side: 0,
        // It stands on the ground, whatever height the blade's middle is said to have.
        up: height / 2 - style.height,
        size: { x: piece.thickness * style.thickness, y: height, z: piece.depth * style.depth },
        roll: 0,
        yaw: 0,
        pitch: fangLean,
        color: piece.color,
        opacity: piece.opacity * style.opacity,
      });
    }
  } else
    for (const part of parts) {
      const lens = {
        shape: 'sphere' as const,
        up: 0,
        pitch: 0,
        color: part.color,
        opacity: part.opacity * style.opacity,
      };
      const thickness = part.thickness * style.thickness;
      const depth = part.depth * style.depth;
      if (style.form === 'level')
        // Two halves, each from the middle of the front back to a tip.
        for (const hand of [-1, 1])
          lenses.push({
            ...lens,
            back: part.back * style.depth + (half / 2) * Math.tan(sweepBack),
            side: (hand * half) / 2,
            size: { x: (part.span * half * 1.12) / Math.cos(sweepBack), y: thickness, z: depth },
            roll: 0,
            yaw: hand * sweepBack,
          });
      else
        lenses.push({
          ...lens,
          back: part.back * style.depth,
          side: 0,
          size: { x: part.span * 2 * half, y: thickness, z: depth },
          roll: Math.PI / 2,
          yaw: 0,
        });
    }
  // Along the blade: sideways for a level one, up and down for an upright one, both for a cross.
  // A fang scores the road: its lines keep to the ground under it.
  const ground = 0.08 - style.height;
  const [spread, low, high] = flat
    ? [0.85 * half, -0.03 * half, 0.03 * half]
    : style.form === 'upright'
      ? [0.1 * half, -0.85 * half, 0.85 * half]
      : [0.3, ground, ground + 0.25];
  const wide = 1 + style.glow.reach;
  // The halo is as wide as the blade lies and as tall as it stands, and never a thin sliver.
  const least = 1.4;
  return {
    lenses,
    ribbons,
    lines: { ...style.lines, spread, height: [low, high] },
    linesFrom: (style.linesFrom ?? 0.7) * style.depth,
    setbackAt:
      style.form === 'crescent' || style.form === 'cross'
        ? (side) => crescentSetback(style.depth, Math.sqrt(Math.max(0, 1 - (side / half) ** 2)))
        : () => 0,
    glow: {
      width: Math.max(least, 2 * half * wide * (flat ? 1 : 0)),
      height: Math.max(least, 2 * half * wide * (level ? 0 : 1)),
      ground: Math.max(0.9, half * wide * (flat ? 1 : 0)),
    },
  };
}
