import { heldFade, swell } from '@run-and-raid/engine-core/runtime/envelope.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { AuraWispStyle, CastAuraStyle } from '#content/combat/hero-fx/types.ts';
import { scattered } from '../scatter.ts';

const segments = 6;

export interface CastAuraRibbon {
  /**
   * Points from tail to head, relative to the caster's feet. `along` is 0 at the tail and 1 at
   * the head.
   */
  readonly points: readonly (Vec3 & { readonly along: number })[];
  readonly opacity: number;
}

/**
 * The ribbons of a cast aura `age` ticks after the cast. Each ribbon runs along its own leaning
 * ring around the caster: it draws itself in, turns with the others and thins out. They differ in
 * size, height, lean and where they start, so the aura wraps the body instead of stacking hoops.
 */
export function sampleCastAura(style: CastAuraStyle, seed: number, age: number): CastAuraRibbon[] {
  const ribbons: CastAuraRibbon[] = [];
  if (age < 0 || age >= style.ticks) return ribbons;
  const t = age / style.ticks;
  const [low, high] = style.height;
  for (let index = 0; index < style.ribbons; index++) {
    const { angle, size, spare } = scattered(seed, index, style.ribbons);
    const radius = style.radius * (0.75 + 0.35 * size);
    // Spread over the height of the body, each drifting upward as it turns.
    const base = low + ((high - low) * (index + spare(0))) / style.ribbons;
    const lean = style.tilt * (2 * spare(1) - 1);
    const leanTowards = 2 * Math.PI * spare(2);
    const head = angle + 2 * Math.PI * style.turns * t;
    const arc = style.arc * Math.min(1, t * 4) * (0.6 + 0.4 * size);
    const points = Array.from({ length: segments + 1 }, (_, step) => {
      const along = step / segments;
      const at = head - arc * (1 - along);
      return {
        x: Math.sin(at) * radius,
        y: base + 0.25 * (high - low) * t + radius * Math.sin(at - leanTowards) * Math.sin(lean),
        z: Math.cos(at) * radius,
        along,
      };
    });
    ribbons.push({ points, opacity: style.opacity * Math.min(1, t * 6) * heldFade(t, 1, 0.5) });
  }
  return ribbons;
}

export interface AuraWisp extends Vec3 {
  readonly width: number;
  readonly opacity: number;
}

/**
 * The wisps of an aura at `clock` ticks, relative to the feet. Each rises on its own clock from
 * its own place around the body, turning and drawing in toward it, swells out of nothing and
 * thins away, and is replaced. `strength` scales them all, to bring an aura in and out.
 */
export function sampleAuraWisps(
  style: AuraWispStyle,
  seed: number,
  clock: number,
  strength = 1,
): AuraWisp[] {
  const [low, high] = style.height;
  const [start, end] = style.width;
  return Array.from({ length: style.count }, (_, index) => {
    const own = clock + style.lifeTicks * scattered(seed, index, style.count).delay * 3;
    const round = Math.floor(own / style.lifeTicks);
    const t = own / style.lifeTicks - round;
    const { angle, size } = scattered(seed + 31 * (round + 1), index, style.count);
    const turned = angle + 0.9 * t;
    const out = style.radius * (0.65 + 0.35 * size) * (1 - 0.35 * t);
    return {
      x: Math.sin(turned) * out,
      y: low + (high - low) * t,
      z: Math.cos(turned) * out,
      width: (start + (end - start) * t) * (0.7 + 0.3 * size),
      opacity: style.opacity * swell(t) * strength,
    };
  });
}
