import { flashOut } from '@run-and-raid/engine-core/runtime/envelope.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { BarrierArcStyle } from '#content/combat/hero-fx/types.ts';
import { chance } from '../scatter.ts';

/** The shell around a protected body: an egg standing on the ground, in metres. */
export const barrierShell = { radius: 0.75, heightScale: 1.39, centre: 0.99 } as const;

/**
 * Whether a body stands inside a shell. A shell is energy around the body: a barrier that soaks
 * up damage, or the protection after a respawn. A guard the body holds itself, such as a blade or
 * a shield held up, and a damage ward close nothing around it; they are drawn as a guard mark.
 */
export function standsInShell(vitals: {
  readonly invulnerable: boolean;
  readonly barrier: number;
}) {
  return vitals.invulnerable || vitals.barrier > 0;
}

export interface BarrierArc {
  /** Points along the arc, relative to the feet of the protected body. */
  readonly points: readonly Vec3[];
  readonly opacity: number;
  /** True on the tick the arc jumps into being: it flashes at its head. */
  readonly struck: boolean;
}

/**
 * The arcs on a charged shell at `tick`. Each arc keeps its place for a few ticks, brightest on
 * the tick it appears, then jumps somewhere else; the arcs jump on different ticks, so the shell
 * is never still. `surge` adds arcs for a moment, when the shell has just taken a hit.
 */
export function sampleBarrierArcs(
  style: BarrierArcStyle,
  seed: number,
  tick: number,
  surge = 0,
): BarrierArc[] {
  const { radius, heightScale, centre } = barrierShell;
  const on = (around: number, up: number): Vec3 => ({
    x: Math.sin(around) * Math.cos(up) * radius * 1.03,
    y: centre + Math.sin(up) * radius * heightScale * 1.03,
    z: Math.cos(around) * Math.cos(up) * radius * 1.03,
  });
  return Array.from({ length: style.count + surge }, (_, index) => {
    const own = tick + chance(seed, index * 3) * style.everyTicks;
    const round = Math.floor(own / style.everyTicks);
    const age = own - round * style.everyTicks;
    const key = seed + 97 * round + 13 * index;
    let around = 2 * Math.PI * chance(key, 1);
    let up = (chance(key, 2) - 0.5) * 2.2;
    let heading = 2 * Math.PI * chance(key, 3);
    const points = [on(around, up)];
    for (let step = 0; step < style.segments; step++) {
      // A kink at every step: lightning never runs straight.
      heading += (chance(key, 10 + step) - 0.5) * 2.4;
      around += (Math.cos(heading) * style.step) / Math.max(0.35, Math.cos(up));
      up = Math.max(-1.25, Math.min(1.25, up + Math.sin(heading) * style.step));
      points.push(on(around, up));
    }
    return {
      points,
      opacity: style.opacity * flashOut(age / style.everyTicks, 1.6),
      struck: age < 1,
    };
  });
}
