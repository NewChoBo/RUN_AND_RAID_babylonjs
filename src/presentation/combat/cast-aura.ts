import { heldFade } from '@run-and-raid/engine-core/runtime/envelope.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { CastAuraStyle } from '#content/combat/hero-fx/types.ts';
import { scattered } from './scatter.ts';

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
