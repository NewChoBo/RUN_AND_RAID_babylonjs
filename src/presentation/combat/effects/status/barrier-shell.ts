import { flashOut } from '@run-and-raid/engine-core/runtime/envelope.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { BarrierArcStyle, BarrierLightStyle } from '#content/combat/hero-fx/types.ts';
import { hash01 } from '@run-and-raid/engine-core/runtime/hash.ts';

/** The shell around a body of no measured size: an egg standing on the ground, in metres. */
export const barrierShell = { radius: 0.75, heightScale: 1.39, centre: 0.99 } as const;

/** The upright box of a body, as its model measures it: metres above the feet and to each side. */
export interface ShellBody {
  readonly head: number;
  readonly halfWidth: number;
  readonly halfDepth: number;
}

/**
 * A shell fitted around a body: an ellipsoid, in metres. `centre` is its height above the feet;
 * the halves run across the body, up it and through it from front to back.
 */
export interface BarrierShellFit {
  readonly centre: number;
  readonly halfWidth: number;
  readonly halfHeight: number;
  readonly halfDepth: number;
}

/** How much wider than the body each shape stands, unless its style says. */
const shellMargin = { egg: 1.15, sphere: 1.2 } as const;
/** An egg is never thinner than this share of the body's height. */
const eggGirth = 0.6;
/** The body the unmeasured egg stands around. A sphere without a measured body takes it in. */
const unmeasured: ShellBody = {
  head: 2 * barrierShell.centre,
  halfWidth: barrierShell.radius / shellMargin.egg,
  halfDepth: barrierShell.radius / shellMargin.egg,
};

/**
 * The shell a style stands around a body. Every renderer and the arcs on the shell fit it here.
 *
 * A sphere, the shape unless the style says, is centred at the middle of the body and reaches
 * past the farthest corner of its box, so the body stays inside however it turns; its foot sinks
 * into the ground. The original's shields were balls. An egg follows the body's height and girth,
 * so its foot rests on the ground. Without a measured body the egg is `barrierShell`, `scale`
 * times as large.
 */
export function fitBarrierShell(
  body: ShellBody | undefined,
  style?: Pick<BarrierLightStyle, 'shell' | 'shellMargin'>,
  scale = 1,
): BarrierShellFit {
  const shape = style?.shell ?? 'sphere';
  const margin = style?.shellMargin ?? shellMargin[shape];
  if (shape === 'sphere') {
    const { head, halfWidth, halfDepth } = body ?? unmeasured;
    const size = body ? 1 : scale;
    const radius = margin * size * Math.hypot(head / 2, halfWidth, halfDepth);
    return {
      centre: (size * head) / 2,
      halfWidth: radius,
      halfHeight: radius,
      halfDepth: radius,
    };
  }
  if (!body) {
    const { radius, heightScale, centre } = barrierShell;
    const girth = (scale * radius * margin) / shellMargin.egg;
    return {
      centre: scale * centre,
      halfWidth: girth,
      halfHeight: girth * heightScale,
      halfDepth: girth,
    };
  }
  const girth = (half: number) => (margin * Math.max(2 * half, eggGirth * body.head)) / 2;
  return {
    centre: body.head / 2,
    halfWidth: girth(body.halfWidth),
    halfHeight: (margin * body.head) / 2,
    halfDepth: girth(body.halfDepth),
  };
}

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
  /** Points along the arc, relative to the feet of the protected body and as the body faces. */
  readonly points: readonly Vec3[];
  readonly opacity: number;
  /** True on the tick the arc jumps into being: it flashes at its head. */
  readonly struck: boolean;
}

/**
 * The arcs on a charged shell at `tick`. Each arc keeps its place for a few ticks, brightest on
 * the tick it appears, then jumps somewhere else; the arcs jump on different ticks, so the shell
 * is never still. `surge` adds arcs for a moment, when the shell has just taken a hit.
 * The arcs lie on `shell`, just outside the glass.
 */
export function sampleBarrierArcs(
  style: BarrierArcStyle,
  seed: number,
  tick: number,
  surge = 0,
  shell: BarrierShellFit = fitBarrierShell(undefined),
): BarrierArc[] {
  const { centre, halfWidth, halfHeight, halfDepth } = shell;
  const on = (around: number, up: number): Vec3 => ({
    x: Math.sin(around) * Math.cos(up) * halfWidth * 1.03,
    y: centre + Math.sin(up) * halfHeight * 1.03,
    z: Math.cos(around) * Math.cos(up) * halfDepth * 1.03,
  });
  return Array.from({ length: style.count + surge }, (_, index) => {
    const own = tick + hash01(seed, index * 3) * style.everyTicks;
    const round = Math.floor(own / style.everyTicks);
    const age = own - round * style.everyTicks;
    const key = seed + 97 * round + 13 * index;
    let around = 2 * Math.PI * hash01(key, 1);
    let up = (hash01(key, 2) - 0.5) * 2.2;
    let heading = 2 * Math.PI * hash01(key, 3);
    const points = [on(around, up)];
    for (let step = 0; step < style.segments; step++) {
      // A kink at every step: lightning never runs straight.
      heading += (hash01(key, 10 + step) - 0.5) * 2.4;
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
