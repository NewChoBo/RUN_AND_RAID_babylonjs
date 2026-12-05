import type { BladeWaveStyle } from '#content/combat/hero-fx/types.ts';
import { sampleSlashArc, type SlashArcLayer } from './slash-arc.ts';

/** How each form of blade leans from level, in radians. */
const leans = {
  level: [0.1],
  upright: [Math.PI / 2 - 0.12],
  cross: [0.8, -0.8],
} as const;

/**
 * The crescents of a blade wave that hits `hitHalfWidth` metres to either side. They are laid
 * out for a cutter standing `behind` metres behind the front of the blade and facing the way it
 * flies, so the blade bows forward. The leading crescent is as wide as the hit; the ones that
 * follow are thinner and no two lie on the same curve.
 */
export function sampleBladeWave(
  style: BladeWaveStyle,
  seed: number,
  hitHalfWidth: number,
): { readonly behind: number; readonly layers: readonly SlashArcLayer[] } {
  const half = style.form === 'upright' ? style.halfSpan : Math.max(style.halfSpan, hitHalfWidth);
  const behind = half / Math.sin(style.bow / 2);
  const arc = {
    color: style.color,
    ticks: 10,
    reachInRadii: 1,
    sweep: style.bow,
    thickness: style.thickness,
    layers: style.layers,
    height: 0,
    opacity: style.opacity,
  };
  // The whole crescent, as a cut stands just after it has been drawn in.
  const layers = leans[style.form].flatMap((tilt, index) =>
    sampleSlashArc({ ...arc, tilt }, seed + index * 17, 3.6, behind, style.bow),
  );
  return { behind, layers };
}
